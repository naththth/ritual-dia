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
    st.put({ ...g.result, onboarded: true, reviewDone: true, autoBrief: false, modules: ['treino', 'dieta', 'pele', 'mente', 'habitos', 'tarefas', 'carreira'] });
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
  await expect(page.getByTestId('ia-plano')).toContainText('Plano gratuito');
  await expect(page.getByTestId('ia-ler')).toBeDisabled();
  await page.goto('./#/cuidados');
  await page.getByTestId('spec-open-skin').click();
  await expect(page).toHaveURL(/#\/ia$/); // em vez de pedir um login que ela já fez
  expect(await page.evaluate(() => Object.keys((window as any).__ctx))).toEqual([]);
});

test('quem administra convida e retira; quem não administra não vê', async ({ page }) => {
  await page.addInitScript(() => {
    let l: any[] = [];
    (window as any).__RITUAL_TEST_CONVITES = (fn: string, a: any) => {
      if (fn === 'convidar') l = [{ email: a.p_email, criado_em: '2026-12-21', entrou: false }, ...l];
      if (fn === 'desconvidar') l = l.filter((x) => x.email !== a.p_email);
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
