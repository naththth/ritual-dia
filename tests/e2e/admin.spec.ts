// O admin, com pessoas inventadas: quem vê, o que mostra, o que envia e se cabe em cada tela.
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import path from 'node:path';
import { medirEncaixe } from './fixtures/encaixe';
import { medirContraste } from './fixtures/contraste';
import { AGORA, painel } from './fixtures/painel';

async function abrir(page: Page, x: { dona?: boolean; painel?: any; tema?: string; correio?: boolean } = {}) {
  await page.clock.setFixedTime(new Date(AGORA));
  await page.addInitScript(({ p, dona, correio }) => {
    (window as any).__RITUAL_TEST_RECURSOS = { links: true, convites: dona, plano: dona ? 'dona' : 'ia' };
    (window as any).__RITUAL_TEST_CONVITES = (fn: string) => (fn === 'convites_listar' ? [{ email: 'nova@exemplo.com', criado_em: '2027-02-01', entrou: false }] : []);
    (window as any).__chamou = [];
    (window as any).__RITUAL_TEST_ADMIN = (fn: string, a: any) => {
      (window as any).__chamou.push([fn, a]);
      if (fn === 'admin_painel') return structuredClone(p);
      if (fn === 'stripe') return { ok: true, correio, ligada: true, teste: true };
      if (fn === 'admin_modelo') { const m = p.modelos.find((k: any) => k.tipo === a.p_tipo); Object.assign(m, { assunto: a.p_assunto, corpo: a.p_corpo, aprovado_em: a.p_aprovar ? p.agora : null }); return null; }
      if (fn === 'enviar') { for (const e of p.emails) if (a.ids.includes(e.id)) e.estado = 'enviado'; return { enviados: a.ids.length, falhas: [] }; }
      return null;
    };
  }, { p: x.painel ?? painel(), dona: x.dona !== false, correio: x.correio !== false });
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.waitForTimeout(500);
  await page.evaluate(async (theme) => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const tx = db.transaction('records', 'readwrite'), st = tx.objectStore('records');
    const g = st.get('settings'); await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true, reviewDone: true, callMe: 'Alex', theme });
    await new Promise((r) => { tx.oncomplete = r; });
  }, x.tema ?? 'claro');
  await page.goto('./#/'); await page.reload();
}
const ROTAS = ['', '/pessoas', '/pessoas/00000000-0000-0000-0000-000000000011', '/pessoas/00000000-0000-0000-0000-000000000006', '/assinaturas', '/comportamento', '/emails', '/convites', '/cupons', '/sistema', '/mais'];

test('só quem administra vê e abre o admin', async ({ page }) => {
  await abrir(page, { dona: false });
  await page.getByTestId('nav-menu').click(); await expect(page.getByTestId('dr-ajustes')).toBeVisible(); await expect(page.getByTestId('dr-admin')).toHaveCount(0);
  await page.goto('./#/admin'); await page.reload(); await page.waitForTimeout(500);
  await expect(page.getByTestId('admin')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__chamou)).toEqual([]);
});

test('entra pelo menu, resolve o que pede ação e volta ao app', async ({ page }) => {
  await abrir(page);
  await page.getByTestId('nav-menu').click(); await page.getByTestId('dr-admin').click();
  const inicio = page.getByTestId('adm-tela-inicio');
  await expect(inicio).toContainText('1 pagamento pendente'); await expect(inicio).toContainText('3 pedidos de convite'); await expect(inicio).toContainText('R$ 399,50');
  await page.getByTestId('adm-pessoas').click(); await expect(page.getByTestId('adm-pessoa')).toHaveCount(13);
  await page.getByTestId('adm-busca').fill('comprido'); await page.getByTestId('adm-pessoa').click();
  await expect(page.getByTestId('adm-tela-ficha')).toContainText('Pagamento recusado'); await expect(page.getByTestId('adm-tela-ficha')).toContainText('22 de fev');
  await page.getByTestId('adm-voltar').click(); await expect(page.getByTestId('nav-menu')).toBeVisible();
});

test('e-mail só sai com texto aprovado e com o toque dela', async ({ page }) => {
  await abrir(page);
  await page.goto('./#/admin/emails');
  const cartas = page.getByTestId('adm-email'); await expect(cartas).toHaveCount(2);
  await expect(cartas.first().getByTestId('adm-enviar')).toHaveCount(0);
  await cartas.first().getByTestId('adm-aprovar-antes').click();
  await page.getByTestId('adm-texto-fim_teste').locator('summary').first().click();
  await page.getByLabel('Assunto').first().fill('Assunto novo');
  await page.getByTestId('adm-aprovar-fim_teste').click();
  await expect(page.getByTestId('adm-texto-fim_teste')).toContainText('Aprovado');
  expect(await page.evaluate(() => (window as any).__chamou.filter((c: any) => c[0] === 'enviar').length)).toBe(0);
  await page.getByRole('tab', { name: /Para enviar/ }).click();
  await cartas.first().getByTestId('adm-enviar').click();
  await expect(page.locator('.sheet')).toContainText('pessoa12@exemplo.com'); await page.getByTestId('confirm-ok').click();
  await expect(cartas).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).__chamou.find((c: any) => c[0] === 'enviar')[1].ids)).toEqual([1]);
});

test('a prévia mostra o e-mail como chega, inteiro e sem passar da tela', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 }); await abrir(page);
  await page.goto('./#/admin/emails');
  await page.getByTestId('adm-email').first().getByText('Ver o e-mail').click();
  const f = page.frameLocator('[data-testid=adm-previa]');
  await expect(f.getByText('CEO da Rittu')).toBeVisible(); await expect(f.getByRole('link', { name: 'Ver os planos' })).toBeVisible();
  await page.waitForTimeout(800);
  const m = await page.getByTestId('adm-previa').evaluate((e: HTMLIFrameElement) => { const d = e.contentDocument!; return { sobra: d.documentElement.scrollWidth - e.clientWidth, falta: d.body.scrollHeight - e.clientHeight, imagens: [...d.images].every((i) => i.naturalWidth > 0) }; });
  expect(m.sobra).toBeLessThanOrEqual(0); expect(m.falta).toBeLessThanOrEqual(2); expect(m.imagens).toBe(true);
  if (process.env.SHOTS) await page.screenshot({ path: '/home/claude/capas/previa.png', fullPage: true });
});

test('a prévia do texto do relatório do mês mostra o relatório inteiro, com o mês trocado', async ({ page }) => {
  const modelo = { tipo: 'relatorio_mensal', nome: 'Relatório do mês', quando: 'Todo dia 1, para quem está no Começo', assunto: 'Seu {mes} na Rittu', corpo: 'Olá, {nome}! Este é o resumo do seu mês, feito com o que você registrou na Rittu.', novidade: true, aprovado_em: null };
  await abrir(page, { painel: painel({ modelos: [modelo] }) });
  await page.goto('./#/admin/emails'); await page.getByRole('tab', { name: 'Textos' }).click();
  await page.getByTestId('adm-texto-relatorio_mensal').locator('summary').first().click();
  await page.getByTestId('adm-texto-relatorio_mensal').getByText('Ver como chega').click();
  const f = page.frameLocator('[data-testid=adm-previa]');
  await expect(f.getByRole('heading', { name: 'Seu fevereiro na Rittu' })).toBeVisible();
  await expect(f.getByText('O que cada plano entrega')).toBeVisible(); await expect(f.getByText('Olá, Ana!')).toBeVisible();
  await expect(f.locator('body')).not.toContainText('{mes}');
});

test('sem a senha do Zoho e sem medição, o admin explica o que falta', async ({ page }) => {
  await abrir(page, { painel: painel({ medicao: false }), correio: false });
  await page.goto('./#/admin/emails'); await expect(page.getByTestId('sem-zoho')).toContainText('ZOHO_SENHA'); await expect(page.getByTestId('adm-enviar').first()).toBeDisabled();
  await page.goto('./#/admin/comportamento'); await expect(page.getByTestId('sem-medicao')).toBeVisible();
});

test('mostra por que saem, o que usam e quem são', async ({ page }) => {
  await abrir(page);
  await page.goto('./#/admin/comportamento');
  const t = page.getByTestId('adm-tela-uso');
  await expect(t).toContainText('Saíram (5)'); await expect(t).toContainText('Usei pouco');
  await page.getByRole('tab', { name: 'O que usam' }).click(); await page.getByRole('button', { name: 'Mulheres' }).click(); await expect(t).toContainText('Quantas de 6 pessoas');
  await page.getByRole('tab', { name: 'Quem são' }).click(); await expect(t).toContainText('Homens');
});

for (const [w, h] of [[320, 568], [360, 740], [390, 844], [768, 1024], [1280, 800], [1920, 1080]]) {
  test(`o admin cabe em ${w} x ${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h }); await page.emulateMedia({ reducedMotion: 'reduce' });
    await abrir(page);
    const achados: string[] = [];
    for (const r of ROTAS) {
      await page.goto(`./#/admin${r}`); await page.waitForTimeout(250);
      achados.push(...(await medirEncaixe(page)).map((a) => `${r} | ${a}`));
      if (process.env.SHOTS) await page.screenshot({ path: `/home/claude/shots/adm-${w}-${r.replace(/[^a-z0-9]+/gi, '_')}.png`, fullPage: true });
    }
    expect(achados, achados.join('\n')).toEqual([]);
  });
}
for (const tema of ['claro', 'escuro']) test(`acessibilidade do admin no tema ${tema}`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await abrir(page, { tema });
  const achados: string[] = [];
  for (const r of ROTAS) {
    await page.goto(`./#/admin${r}`); await page.waitForTimeout(350);
    for (const c of await medirContraste(page)) achados.push(`contraste | ${r} | ${c}`);
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).disableRules(['label-content-name-mismatch']).analyze();
    for (const v of res.violations) for (const n of v.nodes) achados.push(`${v.id} | ${r} | ${n.target.join(' ')} | ${n.any[0]?.message ?? n.failureSummary}`.slice(0, 220));
    if (process.env.SHOTS && tema === 'escuro') await page.screenshot({ path: `/home/claude/shots/adm-esc-${r.replace(/[^a-z0-9]+/gi, '_')}.png`, fullPage: true });
  }
  expect(achados, achados.join('\n')).toEqual([]);
});
