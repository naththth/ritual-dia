// Os planos sem IA (Grátis e Completo) em todas as telas: nenhum pedido sai para a IA e nenhum texto promete o que o plano não tem.
import { test, expect, type Page } from '@playwright/test';
import { semear } from './fixtures/semear';

const ROTAS = ['#/', '#/treino', '#/treino/plano', '#/treino/sessoes', '#/treino/registrar', '#/cuidados', '#/cuidados/rotina', '#/cuidados/produtos', '#/pele?p=am', '#/alimentacao', '#/alimentacao/plano', '#/alimentacao/alimentos', '#/alimentacao/refeicoes', '#/alimentacao/refeicao?m=almoco',
  '#/mente', '#/mente/checkin', '#/mente/tomo', '#/mente/ajustes', '#/ritual/pm', '#/ritual/am', '#/indicadores', '#/evolucao', '#/peso', '#/ciclo', '#/habitos', '#/rastreadores', '#/listas', '#/leitura', '#/calendario', '#/semana',
  '#/carreira', '#/carreira/marca', '#/carreira/crescer', '#/pauta', '#/perfil', '#/ajustes', '#/personalizar', '#/integracoes', '#/configurar', '#/minha-constancia', '#/loja', '#/informacoes', '#/mais', '#/resumo/treino', '#/resumo/dieta'];
/** O que só faz sentido para quem tem IA. "Seu nutricionista" e afins são pessoas de verdade e podem aparecer. */
const PROMESSA = /\bIA\b|treinadora|nutricionista esportiva|tricologista|mentora|(com|para) a (nutricionista|dermatologista)\b|especialistas?\b|entre com google/i;
/** O que pode citar: a cortesia, a privacidade, o prêmio do dia livre, o convite do Grátis e o login que os testes não têm. */
const PODE = [/não vai para a IA/, /^A IA passa este plano/, /com a IA$/, /^A IA segue o que você escrever/, /cortesia/i, /provedor/i, /Inteligência artificial/i, /dia de IA livre/i, /Faz parte dos planos com IA/, /planos com IA/, /^Entre com Google para (conectar seus aplicativos|receber notificações)/, /a dermatologista ou tricologista|Tenho dermatologista ou tricologista/i];

for (const [nome, recursos] of [['completo', { plano: 'completo', cortesia: [] }], ['gratis', { plano: 'gratis', areas: ['treino', 'dieta'], cortesia: ['treino', 'dieta'] }]] as const) {
  test(`${nome}: todas as telas abrem sem chamar nem prometer IA`, async ({ page }) => {
    test.setTimeout(240_000);
    const erros: string[] = [];
    page.on('pageerror', (e) => erros.push(String(e)));
    await semear(page, recursos);
    const achados: string[] = [];
    for (const r of ROTAS) {
      await page.goto('./' + r); await page.reload(); await page.waitForTimeout(450);
      // Abre o que estiver recolhido, para ler também o que está dentro.
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
      const fechados = page.locator('.screen [aria-expanded="false"]');
      for (let i = Math.min(14, await fechados.count()) - 1; i >= 0; i--) await fechados.nth(i).click({ timeout: 800 }).catch(() => undefined);
      await page.waitForTimeout(120);
      // Botão apagado sem motivo à vista é beco sem saída. Setas de data e campos ainda vazios são outra coisa.
      const apagados = await page.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>('button:disabled')].filter((b) => b.offsetParent).map((b) => (b.getAttribute('aria-label') ?? b.innerText).trim()));
      achados.push(...[...new Set(apagados)].filter((b) => !/^(Próxim|Seguinte|Anterior|Adicionar|Guardar|Enviar|Criar|Usar hoje|Trocar|Pedir|(seg|ter|qua|qui|sex|sáb|dom), |\d+ ritos)/.test(b)).map((b) => `${r} | botão apagado: ${b}`));
      const linhas = await page.evaluate(() => {
        const vis = document.body.innerText.split('\n');
        const campos = [...document.querySelectorAll<HTMLElement>('[placeholder],[aria-label]')].filter((e) => e.offsetParent).flatMap((e) => [e.getAttribute('placeholder') ?? '', e.getAttribute('aria-label') ?? '']);
        return [...vis, ...campos].map((x) => x.trim()).filter(Boolean);
      });
      achados.push(...[...new Set(linhas.filter((l) => PROMESSA.test(l) && !PODE.some((p) => p.test(l))))].map((l) => `${r} | ${l.slice(0, 220)}`));
      if (process.env.SHOTS) await page.screenshot({ path: `/home/claude/shots/s-${nome}-${r.replace(/[^a-z]+/gi, '_')}.png`, fullPage: true });
      const pedidos = await page.evaluate(() => (window as any).__pedidos);
      if (pedidos.length) achados.push(`${r} | pediu à IA: ${pedidos}`);
    }
    if (process.env.SHOTS) (await import('node:fs')).writeFileSync(`/tmp/semia-${nome}.txt`, achados.join('\n'));
    expect(erros).toEqual([]);
    expect(achados, achados.join('\n')).toEqual([]);
  });
}

/** IA de mentira que lê, pergunta e monta, como a de verdade. */
const comIA = (page: Page) => page.addInitScript(() => {
  (window as any).__RITUAL_TEST_AI = (t: string, c: any) => {
    (window as any).__pedidos.push(t === 'plan_chat' ? `${c.dominio}:${c.etapa}` : t);
    if (t === 'plano_ler') return { texto: 'Segunda: agachamento 4x6' };
    if (c.etapa === 'perguntas') return { mensagem: 'Só uma pergunta.', perguntas: [{ id: 'q1', texto: 'Quantos dias?', opcoes: ['2', '3'] }] };
    if (c.dominio === 'food') return { mensagem: 'Pronto.', refeicoes: [{ key: 'r1', mealType: 'almoco', name: 'Almoço base', items: [] }], week: { 1: { almoco: 'r1' } } };
    return { mensagem: 'Pronto.', templates: [{ key: 'a', name: 'Força da Rittu', modality: 'musculacao', duration: 45, intensity: 'moderada' }], week: { 1: ['a'] } };
  };
});
const pedidos = (page: Page) => page.evaluate(() => (window as any).__pedidos as string[]);

test('cortesia: monta a semana uma vez, e depois a área fica por conta da pessoa', async ({ page }) => {
  await semear(page, { plano: 'completo', cortesia: ['treino', 'dieta'] });
  await comIA(page);
  await page.goto('./#/treino/plano'); await page.reload();
  await expect(page.getByTestId('cortesia-treino')).toContainText('sem custo');
  if (process.env.SHOTS) await page.screenshot({ path: '/home/claude/shots/c-antes.png', fullPage: true });
  await page.getByTestId('ai-build').click();
  await page.getByRole('button', { name: '3', exact: true }).click();
  await page.getByTestId('chat-build').click();
  await expect(page.getByTestId('chat-draft')).toContainText('Força da Rittu');
  // Fechou sem querer: o plano montado continua lá, sem gastar outra tentativa.
  await page.getByTestId('plan-chat').getByRole('button', { name: 'Fechar' }).first().click();
  await expect(page.getByTestId('plan-chat')).toHaveCount(0);
  await page.getByTestId('ai-build').click();
  await expect(page.getByTestId('chat-draft')).toContainText('Força da Rittu');
  await page.getByTestId('chat-apply').click();
  await expect(page.getByTestId('plan-chat')).toHaveCount(0);
  await expect(page.getByTestId('cortesia-usada-treino')).toBeVisible();
  await expect(page.getByTestId('ai-build')).toHaveCount(0);
  await expect(page.getByTestId('area-treino-plano')).toContainText('Força da Rittu');
  expect(await pedidos(page)).toEqual(['training:perguntas', 'training:montar']);
  if (process.env.SHOTS) await page.screenshot({ path: '/home/claude/shots/c-depois.png', fullPage: true });
  // A dieta tem a dela.
  await page.evaluate(() => { window.location.hash = '#/alimentacao/plano'; });
  await expect(page.getByTestId('cortesia-dieta')).toBeVisible();
});

test('sem IA, as metas saem pela fórmula e a leitura da semana se conclui', async ({ page }) => {
  await semear(page, { plano: 'completo', cortesia: [] });
  await page.goto('./#/perfil'); await page.reload();
  await page.getByTestId('targets-calc').click();
  await expect(page.getByTestId('targets-result')).toContainText('Falta para calcular');
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const tx = db.transaction('records', 'readwrite'), st = tx.objectStore('records'), g = st.get('settings');
    await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, profile: { heightCm: 170, weightKg: 70, birthYear: 1990, sex: 'F', goal: 'manter', activity: 'leve' } });
    await new Promise((r) => { tx.oncomplete = r; });
  });
  await page.reload();
  await page.getByTestId('targets-calc').click();
  await expect(page.getByTestId('targets-result')).toContainText('Mifflin');
  if (process.env.SHOTS) await page.getByTestId('targets-ai').screenshot({ path: '/home/claude/shots/c-metas.png' });
  await page.getByTestId('targets-apply').click();
  await page.goto('./#/');
  await page.getByTestId('week-teaser').click();
  await expect(page.getByTestId('week-review')).toHaveCount(0);
  await page.getByTestId('week-conclude').click();
  await expect(page.getByTestId('week-conclude')).toHaveCount(0);
  await page.goto('./#/');
  await expect(page.getByTestId('timeline')).toBeVisible();
  await expect(page.getByTestId('week-teaser')).toHaveCount(0);
  expect(await pedidos(page)).toEqual([]);
});
