import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';
test.use({ timezoneId: 'America/Sao_Paulo', viewport: { width: 360, height: 760 } });

const ler = (page: Page, kind: string) => page.evaluate(async (k) => {
  const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
  const t: any[] = await new Promise((r) => { const q = db.transaction('records').objectStore('records').getAll(); q.onsuccess = () => r(q.result); });
  return t.filter((x) => x.kind === k);
}, kind);

async function semear(page: Page, recursos: object) {
  await page.clock.setFixedTime(new Date('2026-12-21T10:00:00-03:00'));
  await page.addInitScript((rec) => {
    const w = window as any; w.__RITUAL_TEST_RECURSOS = rec; w.__ctx = {};
    w.__RITUAL_TEST_AI = (task: string, ctx: any) => {
      w.__ctx[task] = ctx;
      if (task === 'ia_pessoal') {
        if (/lembra/.test(ctx.fala_dela)) return { mensagem: 'Anotado.', guardar: [{ area: 'treino', texto: 'Prefere treinar antes do trabalho' }] };
        if (/bebi/.test(ctx.fala_dela)) return { mensagem: 'Separei para você conferir.', registros: [{ tipo: 'agua', ml: 500 }] };
        if (/esquece/.test(ctx.fala_dela)) return { mensagem: 'Troquei.', esquecer: ['iafato:meu'], guardar: [{ area: 'geral', texto: 'Sai cedo às sextas' }, { area: 'ciclo', texto: 'Anotação de área desligada' }] };
        if (/troca/.test(ctx.fala_dela)) return { mensagem: 'Isso muda o seu treino.', encaminhar: { para: 'training', pedido: 'Troca o treino de hoje por um leve' } };
        return { mensagem: 'Oi.' };
      }
      if (task === 'ia_aprender') return { novos: [{ area: 'treino', texto: 'Costuma correr às terças', base: '4 de 4 semanas', vezes: 4 }, { area: 'treino', texto: 'Corre mal à noite', base: '2 de 2', vezes: 2 }, { area: 'geral', texto: 'Gosta de café coado', base: 'x', vezes: 9 }], atualizar: [{ id: 'iafato:meu', texto: 'tentou mudar' }], remover: ['iafato:velho'] };
      return { mensagem: 'ok', acoes: [] };
    };
  }, recursos);
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.waitForTimeout(400);
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const tx = db.transaction('records', 'readwrite'), st = tx.objectStore('records');
    const g = st.get('settings'); await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true, tratamento: 'f', reviewDone: true, autoBrief: false, modules: ['treino', 'dieta', 'pele', 'mente', 'habitos', 'tarefas', 'carreira'] });
    const p = (o: any) => st.put({ kind: 'iafato', createdAt: 5, updatedAt: 5, dirty: 0, deleted: 0, ...o });
    p({ id: 'iafato:meu', area: 'geral', texto: 'Trabalha até tarde às sextas', origem: 'contou' });
    p({ id: 'iafato:velho', area: 'treino', texto: 'Costuma pedalar aos domingos', origem: 'percebeu' });
    p({ id: 'iafato:mente', area: 'mente', texto: 'Dorme pior depois de café à noite', origem: 'percebeu' });
    p({ id: 'iafato:morto', area: 'geral', texto: 'Gosta de café coado', origem: 'percebeu', deleted: 1 });
    await new Promise((r) => { tx.oncomplete = r; });
  });
  await page.goto('./#/'); await page.reload();
}

test('conversa pelo Hoje: guarda o que ouviu, confere antes de registrar e leva à especialista', async ({ page }) => {
  await semear(page, { links: false, convites: false, plano: 'convite' });
  await page.goto('./#/ia');
  await page.getByTestId('ia-nome').fill('Luma');
  await expect(page.getByTestId('ia-nome')).toHaveAttribute('placeholder', 'Rittu');
  await page.getByTestId('ia-genero-m').click();
  await expect(page.getByTestId('ia-tom-animada')).toHaveText('Animado');
  await expect(page.getByTestId('ia-screen')).toContainText('O que ele sabe sobre você');
  await page.getByTestId('ia-tom-animada').click();
  await page.waitForTimeout(700);
  await page.goto('./#/');
  await expect(page.getByTestId('ia-hoje')).toContainText('Falar com Luma');
  await page.getByTestId('ia-hoje').click();
  const falar = async (t: string) => { await page.getByTestId('spec-input').fill(t); await page.getByTestId('spec-send').click(); };
  await falar('lembra que prefiro treinar cedo');
  await expect(page.getByTestId('spec-done')).toContainText('Prefere treinar antes do trabalho');
  const ctx = await page.evaluate(() => (window as any).__ctx.ia_pessoal);
  expect(ctx.seu_nome).toBe('Luma');
  expect(ctx.como_falar_de_si).toContain('masculino');
  expect(ctx.jeito_de_falar).toContain('Animada');
  expect(ctx.ja_sabe.map((x: any) => x.texto)).toContain('Dorme pior depois de café à noite');
  expect(ctx.ultimos_28_dias).toBeTruthy(); expect(ctx.panorama_do_app).toBeTruthy();
  const antes = (await ler(page, 'water')).length;
  await falar('bebi 500 mL de água');
  await expect(page.getByTestId('ia-registros')).toContainText('500 mL');
  expect((await ler(page, 'water')).length).toBe(antes); // nada entra antes de conferir
  await page.getByTestId('ia-registrar').click();
  await expect(page.getByTestId('ia-registros')).toContainText('Registrado');
  expect((await ler(page, 'water')).length).toBe(antes + 1);
  await falar('esquece aquilo da sexta');
  await expect(page.getByTestId('spec-done').last()).toContainText('Esqueci: Trabalha até tarde às sextas');
  await page.getByTestId('spec-undo').click();
  await expect(page.getByTestId('spec-done').last()).toContainText('Desfeito');
  const f = (await ler(page, 'iafato')).filter((x) => !x.deleted).map((x) => x.texto);
  expect(f).toContain('Trabalha até tarde às sextas');
  expect(f).not.toContain('Sai cedo às sextas'); expect(f).not.toContain('Anotação de área desligada');
  await falar('troca meu treino');
  if (process.env.SHOTS) await page.screenshot({ path: '/home/claude/shots/ia-chat.png' });
  await page.getByTestId('ia-encaminhar').click();
  await expect(page).toHaveURL(/#\/treino$/);
  await expect(page.locator('textarea').filter({ hasText: 'Troca o treino de hoje' })).toBeVisible();
});

test('aprende com os registros sem mexer no que a pessoa contou nem repetir o que ela apagou', async ({ page }) => {
  await semear(page, { links: false, convites: false, plano: 'dona' });
  await page.goto('./#/ia');
  await page.getByTestId('ia-ler').click();
  await expect(page.getByTestId('ia-screen')).toContainText('Costuma correr às terças');
  const vivos = (await ler(page, 'iafato')).filter((f) => !f.deleted).map((f) => f.texto);
  expect(vivos).toContain('Trabalha até tarde às sextas');
  expect(vivos).not.toContain('tentou mudar');
  expect(vivos).not.toContain('Corre mal à noite'); // pouca repetição
  expect(vivos).not.toContain('Costuma pedalar aos domingos');
  expect(vivos).not.toContain('Gosta de café coado');
  if (process.env.SHOTS) await page.screenshot({ path: '/home/claude/shots/ia-tela.png', fullPage: true });
  // Corrigido por ela, passa a ser dela.
  await page.getByRole('button', { name: 'Corrigir: Costuma correr às terças' }).click();
  await page.getByTestId('ia-fato-texto').fill('Corre às terças e quintas');
  await page.getByTestId('ia-fato-ok').click();
  await expect.poll(async () => (await ler(page, 'iafato')).find((f) => f.texto === 'Corre às terças e quintas')?.origem).toBe('contou');
  await page.getByRole('button', { name: /^Apagar: Trabalha/ }).click();
  await expect(page.getByTestId('ia-screen')).not.toContainText('Trabalha até tarde');
  // Lê de novo: o texto que ela corrigiu não volta.
  await page.getByTestId('ia-ler').click();
  await page.waitForTimeout(500);
  expect((await ler(page, 'iafato')).filter((f) => !f.deleted).map((f) => f.texto)).not.toContain('Costuma correr às terças');
  // Desligado, some a leitura.
  await page.getByTestId('ia-nao-aprende').click();
  await expect(page.getByTestId('ia-ler')).toHaveCount(0);
});

test('o que ela sabe chega às especialistas, menos o que é da Mente', async ({ page }) => {
  await semear(page, { links: false, convites: false, plano: 'convite' });
  await page.getByTestId('ia-hoje').click();
  await page.getByTestId('spec-input').fill('ando ansiosa'); await page.getByTestId('spec-send').click();
  await expect(page.getByTestId('spec-log')).toContainText('Oi.');
  await page.goto('./#/cuidados'); await page.reload();
  await page.getByTestId('spec-open-skin').click();
  await page.getByTestId('spec-input').fill('oi'); await page.getByTestId('spec-send').click();
  await expect.poll(() => page.evaluate(() => !!(window as any).__ctx.skin_coach)).toBe(true);
  const itens = await page.evaluate(() => (window as any).__ctx.skin_coach.o_que_ja_sabe_dela.itens.map((x: any) => x.sabe));
  expect(itens).toContain('Trabalha até tarde às sextas');
  expect(itens).not.toContain('Dorme pior depois de café à noite');
  // Nem pela conversa com a IA pessoal, que fica no contexto das outras.
  expect(await page.evaluate(() => JSON.stringify((window as any).__ctx.skin_coach))).not.toMatch(/café à noite|ansiosa/);
});

test('plano gratuito: o app funciona, a IA não é chamada e a tela explica', async ({ page }) => {
  await semear(page, { links: false, convites: false, plano: 'gratis' });
  await expect(page.getByTestId('timeline')).toBeVisible();
  await page.getByTestId('ia-hoje').click();
  await expect(page).toHaveURL(/#\/planos$/);
  await expect(page.getByTestId('pl-gratis')).toContainText('Seu plano');
  await page.goto('./#/ia');
  await expect(page.getByTestId('ia-sem-plano')).toBeVisible();
  await expect(page.getByTestId('ia-ler')).toBeDisabled();
  await page.goto('./#/treino');
  await expect(page.getByRole('button', { name: 'Falar com a treinadora' })).toHaveCount(0); // não oferece o que o plano não tem
  expect(await page.evaluate(() => Object.keys((window as any).__ctx))).toEqual([]);
});

test('quem administra convida e retira; quem não administra não vê', async ({ page }) => {
  await page.addInitScript(() => {
    let l: any[] = [];
    (window as any).__RITUAL_TEST_CONVITES = (fn: string, a: any) => {
      if (fn === 'convidar') l = [{ email: a.p_email, criado_em: '2026-12-21', entrou: false }, ...l];
      if (fn === 'desconvidar') l = l.filter((x) => x.email !== a.p_email);
      if (fn === 'pedidos_listar') return { error: 'função ausente' }; // sem pedidos.sql, os convites seguem funcionando
      return fn === 'convites_listar' ? l : null;
    };
  });
  await semear(page, { links: true, convites: true, plano: 'dona' });
  await page.goto('./#/ajustes');
  await page.getByTestId('convites-fold').getByText('Convites').click();
  await page.getByTestId('convite-email').fill('Pessoa@Exemplo.com');
  await page.getByTestId('convite-criar').click();
  await expect(page.getByTestId('convite-linha')).toContainText('pessoa@exemplo.com');
  if (process.env.SHOTS) { await page.getByTestId('convites').scrollIntoViewIfNeeded(); await page.screenshot({ path: '/home/claude/shots/ia-convites.png' }); }
  await page.getByRole('button', { name: 'Retirar', exact: true }).click();
  await page.locator('.sheet, [role=dialog]').getByRole('button', { name: 'Retirar' }).last().click();
  await expect(page.getByTestId('convite-linha')).toHaveCount(0);
});

test('pedidos do site: aparecem na ordem da fila, viram convite e podem ser apagados', async ({ page }) => {
  await page.addInitScript(() => {
    const conv: string[] = []; let ped = [{ email: 'primeira@exemplo.com', areas: ['treino', 'pele', 'nada'], indicado_por: 'amiga@exemplo.com', pedido_em: '2026-12-20T12:00:00Z' }, { email: 'segunda@exemplo.com', areas: [], indicado_por: null, pedido_em: '2026-12-21T12:00:00Z' }];
    (window as any).__RITUAL_TEST_CONVITES = (fn: string, a: any) => {
      if (fn === 'convidar') conv.push(a.p_email);
      if (fn === 'pedido_apagar') ped = ped.filter((x) => x.email !== a.p_email);
      return fn === 'pedidos_listar' ? ped.map((x) => ({ ...x, convidado: conv.includes(x.email) })) : fn === 'convites_listar' ? conv.map((email) => ({ email, criado_em: '2026-12-21', entrou: false })) : null;
    };
  });
  await semear(page, { links: true, convites: true, plano: 'dona' });
  await page.goto('./#/ajustes');
  await page.getByTestId('convites-fold').getByText('Convites').click();
  const l = page.getByTestId('pedido-linha');
  await expect(l).toHaveCount(2);
  await expect(l.first()).toContainText('1. primeira@exemplo.com'); await expect(l.first()).toContainText('Treino, Cuidados'); await expect(l.first()).toContainText('Indicação de amiga@exemplo.com');
  if (process.env.SHOTS) { await page.getByTestId('pedidos').scrollIntoViewIfNeeded(); await page.screenshot({ path: '/home/claude/shots/pedidos.png' }); }
  await l.first().getByTestId('pedido-convidar').click();
  await expect(l).toHaveCount(1);
  await expect(page.getByTestId('convite-linha')).toContainText('primeira@exemplo.com');
  await l.getByTestId('pedido-apagar').click();
  await page.locator('.sheet, [role=dialog]').getByRole('button', { name: 'Apagar' }).last().click();
  await expect(page.getByTestId('pedidos')).toHaveCount(0);
});

test('plano grátis: escolhe 2 áreas, troca uma e o resto fica guardado', async ({ page }) => {
  await semear(page, { links: false, convites: false, plano: 'gratis', teto: 0 });
  const alvo = page.getByTestId('areas-gratis');
  await page.goto('./#/planos');
  await expect(alvo).toContainText('Escolha 2 áreas');
  await page.getByTestId('ag-pele').click();
  await expect(alvo).toContainText('mais uma');
  await page.getByTestId('ag-mente').click();
  await expect(alvo).toContainText('Dá para trocar uma por mês');
  await page.getByTestId('ag-ciclo').click(); // estava desligada em Personalizar
  if (process.env.SHOTS) await page.screenshot({ path: '/home/claude/shots/planos-gratis.png', fullPage: true });
  await page.getByTestId('ag-sai-mente').click();
  await expect(alvo).toContainText('Você já fez a troca deste mês');
  await expect(page.getByTestId('ag-ciclo')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('ag-leitura').click();
  await expect(page.getByTestId('ag-troca')).toHaveCount(0);
  await page.evaluate(() => { window.location.hash = '#/mente'; });
  await expect(page.getByTestId('modulo-desligado')).toContainText('fora do seu plano');
  await page.evaluate(() => { window.location.hash = '#/cuidados'; });
  await expect(page.getByTestId('modulo-desligado')).toHaveCount(0);
  await expect.poll(async () => (await ler(page, 'settings'))[0].modules).toEqual(['treino', 'dieta', 'pele', 'mente', 'habitos', 'tarefas', 'carreira', 'ciclo']);
});

test('planos: sem venda não há botão; com venda, confirma e vai à página de pagamento', async ({ page }) => {
  await semear(page, { links: false, convites: false, plano: 'completo', teto: 0, venda: false });
  await page.goto('./#/planos');
  await expect(page.getByTestId('pl-completo')).toContainText('Seu plano');
  await expect(page.getByTestId('sem-venda')).toBeVisible();
  await expect(page.getByTestId('assinar-ia')).toHaveCount(0);
  await page.addInitScript(() => {
    (window as any).__RITUAL_TEST_RECURSOS = { links: false, convites: false, plano: 'gratis', teto: 0, venda: true };
    (window as any).__RITUAL_TEST_PAGAR = (a: string, p: string) => `${location.pathname}#/pago-${a}-${p}`;
  });
  await page.reload();
  await page.getByTestId('assinar-ia').click();
  await expect(page.getByText('renovação automática')).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: '/home/claude/shots/planos-assinar.png' });
  await page.getByTestId('confirm-ok').click();
  await expect(page).toHaveURL(/pago-assinar-ia$/);
});

test('convite vê o uso do mês, sem botão de compra', async ({ page }) => {
  await semear(page, { links: false, convites: false, plano: 'convite', teto: 200, usos: 37, venda: true });
  await page.goto('./#/planos');
  await expect(page.getByTestId('uso-ia')).toContainText('19%');
  await expect(page.getByTestId('assinar-ia')).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: '/home/claude/shots/planos-convite.png', fullPage: true });
});

test('assinatura parada: continua dando para arrumar o cartão', async ({ page }) => {
  await semear(page, { links: false, convites: false, plano: 'gratis', teto: 0, venda: false, paga: false, gerencia: true });
  await page.goto('./#/planos');
  await expect(page.getByTestId('plano-parado')).toBeVisible();
  await expect(page.getByTestId('gerenciar')).toBeVisible();
});
