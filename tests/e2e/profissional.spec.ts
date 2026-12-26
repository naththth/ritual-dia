import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';
test.use({ timezoneId: 'America/Sao_Paulo', viewport: { width: 360, height: 760 } });
const CHAVE = 'k'.repeat(43);

async function semear(page: Page, extra: any[] = []) {
  await page.clock.setFixedTime(new Date('2026-12-23T10:00:00-03:00'));
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.waitForTimeout(400);
  await page.evaluate(async (extra) => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const tx = db.transaction('records', 'readwrite'), st = tx.objectStore('records');
    const g = st.get('settings'); await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true, reviewDone: true });
    const p = (o: any) => st.put({ createdAt: 5, updatedAt: 5, dirty: 0, deleted: 0, ...o });
    p({ id: 'wtemplate:a', kind: 'wtemplate', name: 'Força A', modalityId: 'mod:musculacao', duration: 45, intensity: 'moderada' });
    p({ id: 'wtemplate:b', kind: 'wtemplate', name: 'Corrida leve', modalityId: 'mod:corrida', duration: 30, intensity: 'leve' });
    p({ id: 'plan:t', kind: 'plan', domain: 'training', validFrom: '2026-12-01', training: { 1: ['wtemplate:a'], 3: ['wtemplate:b'] } });
    p({ id: 'workout:1', kind: 'workout', date: '2026-12-15', modalityId: 'mod:corrida', duration: 40, rpe: 6, intensity: 'moderada' });
    for (const x of extra) p(x);
    await new Promise((r) => { tx.oncomplete = r; });
  }, extra);
  await page.goto('./#/'); await page.reload();
}

test('cria o link só com o que ela marcou, recebe o plano de volta e usa', async ({ page }) => {
  await page.addInitScript((chave) => {
    const w = window as any; w.__links = []; w.__pedidos = [];
    w.__RITUAL_TEST_LINKS = (c: any) => {
      w.__pedidos.push(c);
      const L = JSON.parse(sessionStorage.getItem('L') ?? '[]');
      if (c.acao === 'criar') { L.push({ id: 'l1', area: c.area, para: c.para, criado_em: '2026-12-23T13:00:00Z', expira_em: '2026-12-30T13:00:00Z', cancelado: false, visitas: 0 }); sessionStorage.setItem('L', JSON.stringify(L)); return { chave, link: L[0] }; }
      if (c.acao === 'usado') { L[0].usado_em = '2026-12-23T13:00:00Z'; sessionStorage.setItem('L', JSON.stringify(L)); return { ok: true }; }
      if (c.acao === 'cancelar') { sessionStorage.setItem('L', '[]'); return { ok: true }; }
      return { links: L };
    };
  }, CHAVE);
  await semear(page);
  await page.goto('./#/resumo/treino');
  const s = page.getByTestId('link-pro');
  await s.getByRole('button', { name: 'Treino a treino' }).click(); // fica de fora
  await page.getByTestId('link-para').fill('Prof. Teste');
  await page.getByTestId('link-criar').click();
  await expect(page.getByTestId('link-url')).toHaveText(new RegExp(`/ritual-dia/profissional\\.html#${CHAVE}$`));
  if (process.env.SHOTS) { await s.scrollIntoViewIfNeeded(); await page.waitForTimeout(600); await page.screenshot({ path: '/home/claude/shots/l-1.png' }); }
  const pedido = await page.evaluate(() => (window as any).__pedidos.find((c: any) => c.acao === 'criar'));
  expect(pedido.resumo.secoes.map((x: any) => x.titulo)).not.toContain('Treino a treino');
  expect(pedido).toMatchObject({ area: 'treino', para: 'Prof. Teste', dias: 7 });
  await expect(page.getByTestId('link-linha')).toContainText('Ainda não foi aberto');
  // O profissional respondeu: aparece no Hoje e vira o plano do treinador.
  await page.evaluate(() => { const L = JSON.parse(sessionStorage.getItem('L')!); Object.assign(L[0], { devolucao: 'Segunda: agachamento 4x6\nQuarta: corrida 40 min', devolvido_por: 'Prof. Teste', devolvido_em: '2026-12-23T12:00:00Z' }); sessionStorage.setItem('L', JSON.stringify(L)); });
  await page.goto('./#/'); await page.reload();
  await expect(page.getByTestId('plano-chegou')).toContainText('agachamento 4x6');
  if (process.env.SHOTS) { await page.getByTestId('plano-chegou').scrollIntoViewIfNeeded(); await page.waitForTimeout(600); await page.screenshot({ path: '/home/claude/shots/l-2.png' }); }
  await page.getByTestId('link-usar').click();
  await expect(page.getByTestId('qd-treino')).toContainText('Com treinador');
  await page.getByTestId('plano-abrir-treino').click();
  await expect(page.getByTestId('plano-texto-treino')).toHaveValue(/corrida 40 min/);
});

test('página do profissional: mostra o resumo como texto, envia o plano e avisa quando o link venceu', async ({ page }) => {
  const pedidos: any[] = [];
  await page.route('**/functions/v1/ritual-link', async (r) => {
    const c = r.request().postDataJSON(); pedidos.push(c);
    if (c.chave !== CHAVE) return r.fulfill({ status: 404, json: { error: 'Este link não vale mais. Peça um novo a quem te enviou.' } });
    if (c.acao === 'ver') return r.fulfill({ json: { area: 'treino', para: 'Prof. Teste', expira_em: '2026-12-30T13:00:00Z', devolvido_em: null, resumo: { titulo: 'Resumo de treino', periodo: '26/11 a 23/12', secoes: [{ titulo: 'No período', linhas: ['12 treinos', '<img src=x onerror="window.__xss=1">'] }] } } });
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto(`./profissional.html#${CHAVE}`);
  await expect(page.getByRole('heading', { name: 'Resumo de treino' })).toBeVisible();
  await expect(page.locator('li').nth(1)).toHaveText('<img src=x onerror="window.__xss=1">');
  expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.env.SHOTS) await page.screenshot({ path: '/home/claude/shots/l-3.png', fullPage: true });
  await page.getByLabel('Seu nome').fill('Prof. Teste');
  await page.getByLabel('Plano ou orientações').fill('Segunda: agachamento 4x6');
  await page.getByRole('button', { name: 'Enviar plano' }).click();
  await expect(page.getByText('Plano enviado')).toBeVisible();
  expect(pedidos.at(-1)).toMatchObject({ acao: 'devolver', nome: 'Prof. Teste', texto: 'Segunda: agachamento 4x6' });
  await page.goto('./privacidade.html'); await page.goto(`./profissional.html#${'x'.repeat(43)}`);
  await expect(page.getByText('Este link não vale mais.')).toBeVisible();
});

test('semana fugiu do previsto: propõe, encaixa com um toque e desfaz', async ({ page }) => {
  await semear(page);
  const c = page.getByTestId('ajuste-semana');
  await expect(c).toContainText('Força A');
  await expect(c).toContainText('quinta');
  if (process.env.SHOTS) { await c.scrollIntoViewIfNeeded(); await page.waitForTimeout(600); await page.screenshot({ path: '/home/claude/shots/l-4.png' }); }
  await page.getByTestId('ajuste-sim').click();
  await expect(c).toHaveCount(0);
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(c).toBeVisible();
  await page.getByTestId('ajuste-nao').click();
  await expect(c).toHaveCount(0);
  await page.reload(); await page.waitForTimeout(800);
  await expect(c).toHaveCount(0);
});

test('planilha do LinkedIn: mostra o que achou e só grava depois do sim', async ({ page }) => {
  const { zipSync, strToU8 } = await import('fflate');
  const u = (n: number) => `https://www.linkedin.com/feed/update/urn:li:activity:700000000000000000${n}`;
  const frases = ['URL da publicação', 'Data de publicação', 'Impressões', u(1), u(2)];
  const linha = (n: number, a: number, d: string, v: string) => `<row r="${n}"><c r="A${n}" t="s"><v>${a}</v></c><c r="B${n}" t="inlineStr"><is><t>${d}</t></is></c><c r="C${n}"><v>${v}</v></c></row>`;
  const xlsx = Buffer.from(zipSync({
    'xl/sharedStrings.xml': strToU8(`<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${frases.map((f) => `<si><t>${f}</t></si>`).join('')}</sst>`),
    'xl/worksheets/sheet1.xml': strToU8(`<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>${linha(2, 3, '16/12/2026', '1204')}${linha(3, 4, '09/12/2026', '640')}</sheetData></worksheet>`)
  }));
  await semear(page, [{ id: 'post:1', kind: 'post', title: 'Post casado', status: 'publicado', date: '2026-12-16' }]);
  await page.goto('./#/carreira'); await page.getByPlaceholder('Nome da empresa').fill('Acme'); await page.getByRole('button', { name: 'Usar este nome' }).click();
  await page.goto('./#/carreira/marca');
  await page.getByTestId('planilha-arquivo').setInputFiles({ name: 'analise.xlsx', mimeType: 'application/octet-stream', buffer: xlsx });
  await expect(page.getByTestId('planilha-previa')).toContainText('Post casado: 1.204 impressões');
  await expect(page.getByTestId('planilha-guardar')).toHaveText('Guardar números (1)');
  if (process.env.SHOTS) { await page.getByTestId('planilha-previa').scrollIntoViewIfNeeded(); await page.waitForTimeout(600); await page.screenshot({ path: '/home/claude/shots/l-5.png' }); }
  await page.getByRole('checkbox', { name: /Criar também/ }).click();
  await page.getByTestId('planilha-guardar').click();
  await page.getByRole('button', { name: /^Publicados/ }).click();
  await expect(page.getByTestId('post-row')).toHaveCount(2);
  await expect(page.getByTestId('brand-posts')).toContainText('640 impressões');
  await page.getByTestId('planilha-arquivo').setInputFiles({ name: 'foto.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('não é planilha') });
  await expect(page.getByText('Não consegui abrir. Use o arquivo .xlsx que o LinkedIn exporta.')).toBeVisible();
});

test('sem aceite não segue; IA desligada some do app e o tema escuro fica', async ({ page }) => {
  await page.goto('./'); await page.getByTestId('start-novo').click();
  await expect(page.getByTestId('wz-seguir')).toBeDisabled();
  await page.getByTestId('wz-aceite').check();
  await expect(page.getByTestId('wz-seguir')).toBeEnabled();
  await page.evaluate(() => { (window as any).__RITUAL_TEST_AI = () => ({}); });
  await semear(page);
  await page.goto('./#/ajustes'); await page.getByTestId('privacidade').getByRole('button').first().click();
  await page.getByTestId('ia-desligada').click();
  await expect(page.getByTestId('ia-desligada')).toHaveAttribute('aria-pressed', 'true');
  await page.goto('./#/personalizar'); await page.getByTestId('tema-escuro').click();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro');
});
