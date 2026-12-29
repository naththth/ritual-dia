// Entrar só com o básico e configurar as áreas depois, pelo selo no alto do Hoje.
import { test, expect, type Page } from '@playwright/test';
import { medirEncaixe } from './fixtures/encaixe';
import { medirContraste } from './fixtures/contraste';

const shot = async (page: Page, n: string) => { if (process.env.SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `/home/claude/shots/cd-${n}.png` }); } };
async function escolher(page: Page, mods: string[], convite = true) {
  await page.clock.setFixedTime(new Date('2026-12-21T10:00:00-03:00'));
  if (convite) await page.addInitScript(() => { (window as any).__RITUAL_TEST_RECURSOS = { links: false, convites: false, plano: 'convite', teto: 200, usos: 0, conviteAte: '2027-01-04T10:00:00-03:00', desconto: true, venda: false }; });
  await page.goto('./'); await page.getByTestId('start-novo').click();
  await page.getByTestId('wz-nome').fill('Alex'); await page.getByTestId('wz-aceite').check(); await page.getByTestId('wz-seguir').click();
  for (const m of mods) await page.getByTestId(`md-${m}`).click();
  await page.getByTestId('wz-seguir').click();
}
const passo = (page: Page, p: string) => expect(page.getByTestId('wizard')).toHaveAttribute('data-passo', p);

test('depois: abre o Hoje em três telas, o selo leva à lista e cada área concluída sai dela', async ({ page }) => {
  await escolher(page, ['treino', 'dieta', 'leitura', 'tarefas']);
  await passo(page, 'quando'); await expect(page.getByTestId('wizard')).toContainText('3 de 3'); await expect(page.getByTestId('wizard')).toContainText('São 5 telas curtas'); await shot(page, 'pergunta');
  await page.getByTestId('wz-depois').click();
  await expect(page.getByTestId('day-title')).toContainText('Alex');
  await expect(page.getByTestId('selo-convite')).toBeVisible(); await expect(page.getByTestId('primeiros-passos')).toHaveCount(0);
  await shot(page, 'hoje');
  for (const w of [320, 360, 375, 393, 430, 600, 844]) {
    await page.setViewportSize({ width: w, height: 852 }); await page.waitForTimeout(150);
    expect(await medirEncaixe(page), `Hoje em ${w}`).toEqual([]);
    const [a, b, m] = await Promise.all([page.getByTestId('selo-convite'), page.getByTestId('selo-areas'), page.locator('.topbar .wordmark')].map(async (x) => (await x.boundingBox())!));
    expect(Math.abs(a.y - b.y)).toBeLessThan(1); expect(b.x).toBeGreaterThanOrEqual(a.x + a.width); expect(b.x + b.width).toBeLessThanOrEqual(w);
    expect(a.x, `selo sobre o nome em ${w}`).toBeGreaterThanOrEqual(m.x + m.width);
    if (w === 320) await shot(page, 'hoje-320');
  }
  await page.setViewportSize({ width: 393, height: 852 });
  expect(await medirContraste(page)).toEqual([]);
  await page.reload(); // continua lá na próxima abertura
  await page.getByTestId('selo-areas').click();
  await expect(page.locator('[data-testid^="cf-"].lib-item')).toHaveCount(5); await shot(page, 'lista'); expect(await medirEncaixe(page)).toEqual([]);
  // Fora de ordem, e o voltar do celular devolve à lista sem tirar nada.
  await page.getByTestId('cf-leitura').click(); await expect(page.getByTestId('configurar-tela')).toBeVisible(); await page.goBack();
  await expect(page.getByTestId('cf-leitura')).toBeVisible();
  await page.getByTestId('cf-leitura').click(); await page.getByRole('radio', { name: '12', exact: true }).click(); await page.getByTestId('cf-concluir').click();
  await expect(page.getByTestId('cf-leitura')).toHaveCount(0); await expect(page.getByTestId('cf-treino')).toBeVisible();
  await page.getByTestId('cf-treino').click(); await page.getByRole('button', { name: 'seg' }).click(); await shot(page, 'treino'); await page.getByTestId('cf-concluir').click();
  // Em branco também conclui: a pessoa decidiu não responder.
  for (const p of ['corpo', 'dieta', 'sono']) { await page.getByTestId(`cf-${p}`).click(); await page.getByTestId('cf-concluir').click(); await expect(page.getByTestId(`cf-${p}`)).toHaveCount(0); }
  await expect(page.getByTestId('cf-pronto')).toBeVisible(); await page.getByTestId('cf-hoje').click();
  await expect(page.getByTestId('day-screen')).toBeVisible(); await expect(page.getByTestId('selo-areas')).toHaveCount(0);
  await expect(page.getByTestId('primeiros-passos')).toBeVisible(); // volta o que ainda depende dela
  await page.goto('./#/perfil?s=resumo');
  await expect(page.getByTestId('inf-leitura')).toContainText('12 livros'); await expect(page.getByTestId('inf-treino')).toContainText('seg');
});

test('começou e cansou: o que respondeu fica e só o resto vai para depois', async ({ page }) => {
  await escolher(page, ['treino', 'leitura'], false);
  await page.getByTestId('wz-seguir').click(); await passo(page, 'corpo');
  await page.getByLabel('Altura').fill('170'); await page.getByTestId('wz-seguir').click(); await passo(page, 'treino');
  await page.getByRole('button', { name: 'seg' }).click(); await page.getByTestId('wz-seguir').click(); await passo(page, 'sono');
  await page.getByTestId('wz-depois').click();
  await expect(page.getByTestId('selo-areas')).toContainText('Configurar áreas'); await shot(page, 'sem-convite');
  await page.getByTestId('selo-areas').click();
  await expect(page.locator('[data-testid^="cf-"].lib-item')).toHaveCount(2); await expect(page.getByTestId('cf-sono')).toBeVisible();
  await page.goto('./#/perfil?s=resumo'); await expect(page.getByTestId('inf-treino')).toContainText('seg');
  // Quem não quer ser lembrado tira o selo.
  await page.goto('./#/configurar'); await page.getByTestId('cf-dispensar').click();
  await expect(page.getByTestId('day-screen')).toBeVisible(); await expect(page.getByTestId('selo-areas')).toHaveCount(0);
});

test('só áreas sem perguntas: não há o que perguntar', async ({ page }) => {
  await escolher(page, ['tarefas'], false); await passo(page, 'cores');
});

test('parar no meio de uma tela guarda o que já estava nela', async ({ page }) => {
  await escolher(page, ['treino', 'habitos'], false);
  await page.getByTestId('wz-seguir').click(); await page.getByTestId('wz-seguir').click(); await passo(page, 'treino');
  await page.getByRole('button', { name: 'Corrida', exact: true }).click(); await page.getByTestId('ac-treino-pro').click();
  await page.getByTestId('wz-depois').click(); await page.getByTestId('selo-areas').click();
  // Preenchida em parte: a especialidade e quem define o plano já estão gravados.
  await expect(page.getByTestId('cf-treino')).toHaveCount(0); await expect(page.getByTestId('cf-habitos')).toBeVisible();
  await page.goto('./#/treino/plano'); await expect(page.getByTestId('trazer-plano').or(page.getByText(/treinador/i)).first()).toBeVisible();
});

test('tela abandonada na lista não é gravada junto com outra', async ({ page }) => {
  await escolher(page, ['treino', 'leitura'], false);
  await page.getByTestId('wz-depois').click(); await page.getByTestId('selo-areas').click();
  await page.getByTestId('cf-treino').click(); await page.getByRole('button', { name: 'seg' }).click(); await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  await page.getByTestId('cf-corpo').click(); await page.getByLabel('Altura').fill('170'); await page.getByTestId('cf-concluir').click();
  await expect(page.getByTestId('cf-corpo')).toHaveCount(0); await expect(page.getByTestId('cf-treino')).toBeVisible();
  await page.goto('./#/perfil?s=resumo'); await expect(page.getByTestId('inf-treino')).toContainText('Falta preencher');
});

test('rascunho de antes da pergunta: "depois" guarda as telas já respondidas', async ({ page }) => {
  await escolher(page, ['treino', 'habitos'], false);
  await page.getByTestId('wz-seguir').click(); await page.getByTestId('wz-seguir').click(); await passo(page, 'treino');
  await page.getByRole('button', { name: 'seg' }).click(); await page.getByTestId('wz-seguir').click(); await passo(page, 'sono'); await page.waitForTimeout(300);
  const mexeu = await page.evaluate(() => new Promise<boolean>((ok, erro) => { // tira do rascunho os campos novos
    void indexedDB.databases().then((l) => { for (const { name } of l) { const a = indexedDB.open(name!); a.onerror = erro; a.onsuccess = () => {
      const b = a.result; if (!b.objectStoreNames.contains('meta')) { b.close(); return; }
      const t = b.transaction('meta', 'readwrite'), m = t.objectStore('meta'), g = m.get('jornada');
      g.onsuccess = () => { const x = g.result; const v = x.value; delete v.feitos; delete v.r.quando; m.put(x); }; t.oncomplete = () => { b.close(); ok(true); };
    }; } });
  }));
  expect(mexeu).toBe(true);
  await page.reload(); await passo(page, 'sono'); await page.getByTestId('wz-depois').click(); await page.getByTestId('selo-areas').click();
  await expect(page.locator('[data-testid^="cf-"].lib-item')).toHaveCount(2); await expect(page.getByTestId('cf-treino')).toHaveCount(0);
});
