// Tela de Planos como a vê quem não é a dona: o mês em exemplos e os botões de assinar e trocar.
import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';

async function abrirPlanos(page: Page, recursos: Record<string, unknown>) {
  await page.addInitScript((r) => { (window as any).__RITUAL_TEST_RECURSOS = { links: false, convites: false, ...r }; }, recursos);
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.waitForTimeout(800);
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const tx = db.transaction('records', 'readwrite'), st = tx.objectStore('records');
    const g = st.get('settings'); await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true, reviewDone: true, callMe: 'Alex' });
    await new Promise((r) => { tx.oncomplete = r; });
  });
  await page.goto('./#/planos'); await page.reload();
  await expect(page.getByTestId('pl-ia')).toBeVisible();
}
const shot = async (page: Page, n: string) => { if (process.env.SHOTS) { await page.waitForTimeout(800); await page.screenshot({ path: `/home/claude/shots/pl-${n}.png`, fullPage: true }); } };

test('quem está no grátis vê o que cada plano inclui e assina qualquer plano', async ({ page }) => {
  await abrirPlanos(page, { plano: 'gratis', teto: 0, venda: true });
  await expect(page.getByTestId('pl-ia')).toContainText('Com esse valor, você acessa');
  await expect(page.getByTestId('planos-screen')).not.toContainText(/\d usos|usos de IA/i);
  for (const p of ['completo', 'ia', 'ia_mais', 'ilimitado']) await expect(page.getByTestId(`assinar-${p}`)).toContainText('Assinar o');
  await expect(page.getByTestId('voltar-gratis')).toHaveCount(0);
  await shot(page, 'gratis');
});

test('quem já assina troca de plano ou volta para o grátis', async ({ page }) => {
  await abrirPlanos(page, { plano: 'ia', teto: 200, usos: 40, venda: true, paga: true, gerencia: true });
  await expect(page.getByTestId('pl-ia')).toContainText('Seu plano');
  for (const p of ['completo', 'ia_mais', 'ilimitado']) await expect(page.getByTestId(`assinar-${p}`)).toHaveText('Mudar para este');
  await expect(page.getByTestId('voltar-gratis')).toBeVisible();
  await expect(page.getByTestId('gerenciar')).toBeVisible();
  await shot(page, 'assinante');
});

test('o atalho para os planos na tela da IA não parece link cru do navegador', async ({ page }) => {
  await abrirPlanos(page, { plano: 'gratis', teto: 0, venda: true });
  await page.goto('./#/ia');
  const atalho = page.getByTestId('ia-plano');
  await expect(atalho).toHaveCSS('text-decoration-line', 'none');
  expect(await atalho.evaluate((e) => getComputedStyle(e).color === getComputedStyle(e.parentElement!).color)).toBe(true);
  await atalho.scrollIntoViewIfNeeded();
  if (process.env.SHOTS) { await page.waitForTimeout(800); await page.screenshot({ path: '/home/claude/shots/pl-atalho.png' }); }
});

test('os planos continuam ao alcance por dentro de Ajustes', async ({ page }) => {
  await abrirPlanos(page, { plano: 'gratis' });
  await page.evaluate(() => { window.location.hash = '#/ajustes'; });
  await page.getByTestId('set-planos').click();
  await expect(page.getByTestId('planos-screen')).toBeVisible();
});

test('quem já tinha assinado cancela e recebe o e-mail pronto para o reembolso', async ({ page }) => {
  await page.addInitScript(() => { (window as any).__RITUAL_TEST_CANCELAR = () => ({ reembolso: 0, pendente: 6990 }); });
  await abrirPlanos(page, { plano: 'ia', teto: 200, usos: 40, venda: true, paga: true, gerencia: true });
  await page.getByTestId('cancelar-assinatura').click();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('plano-cancelado')).toContainText('R$ 69,90');
  await expect(page.getByTestId('pedir-reembolso')).toHaveAttribute('href', /^mailto:/);
});

test('cancela a assinatura pelo app e a tela confirma o reembolso', async ({ page }) => {
  await page.addInitScript(() => { (window as any).__RITUAL_TEST_CANCELAR = () => ({ reembolso: 6990 }); });
  await abrirPlanos(page, { plano: 'ia', teto: 200, usos: 40, venda: true, paga: true, gerencia: true });
  await page.getByTestId('cancelar-assinatura').click();
  await expect(page.getByRole('button', { name: 'Manter' })).toBeVisible();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('plano-cancelado')).toContainText('R$ 69,90');
  await shot(page, 'cancelada');
});

test('convite: vê até quando vale, o desconto e, quando acaba, escolhe as 2 áreas pelo Hoje', async ({ page }) => {
  const em = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
  await abrirPlanos(page, { plano: 'convite', teto: 200, usos: 10, conviteAte: em(1.5), desconto: true, venda: true });
  await expect(page.getByTestId('plano-fora')).toContainText('Seus 14 dias completos'); await expect(page.getByTestId('plano-fora')).toContainText('segue no Começo');
  await expect(page.getByTestId('plano-desconto')).toContainText('20%'); await expect(page.getByTestId('pl-ia')).toContainText('R$ 63,92'); await expect(page.getByTestId('assinar-ia')).toHaveCount(0);
  await expect(page.getByTestId('plano-atual')).toContainText('Convite - completo'); await expect(page.getByTestId('plano-atual')).toContainText('Depois, o Começo');
  await shot(page, 'convite');
  await page.goto('./#/'); await expect(page.getByTestId('aviso-convite')).toContainText('Mais 2 dias'); await expect(page.getByTestId('plano-hoje')).toContainText('Faltam 2 dias com tudo liberado'); await shot(page, 'convite-hoje');
  await page.addInitScript((ate) => { (window as any).__RITUAL_TEST_RECURSOS = { links: false, convites: false, plano: 'gratis', teto: 0, venda: true, conviteAte: ate, desconto: true }; }, em(-1));
  await page.reload(); await page.getByTestId('aviso-convite').click();
  await expect(page.getByTestId('areas-gratis')).toContainText('Escolha 2 áreas');
  await page.getByTestId('assinar-ia').click(); await expect(page.getByText('R$ 63,92 por mês nos 3 primeiros meses e R$ 79,90 depois')).toBeVisible();
});
test('quem não veio por convite não vê desconto nem aviso', async ({ page }) => {
  await abrirPlanos(page, { plano: 'gratis', teto: 0, venda: true });
  await expect(page.getByTestId('plano-desconto')).toHaveCount(0); await page.goto('./#/'); await expect(page.getByTestId('day-title')).toBeVisible(); await expect(page.getByTestId('aviso-convite')).toHaveCount(0);
  await expect(page.getByTestId('plano-hoje')).toContainText('Plano Começo');
});

test('mensal ou anual: a escolha muda o preço, a confirmação e o que vai para o pagamento', async ({ page }) => {
  await page.addInitScript(() => { (window as any).__RITUAL_TEST_PAGAR = (a: string, p: string, c: string) => `${location.pathname}#/pago-${a}-${p}-${c}`; });
  await abrirPlanos(page, { plano: 'gratis', teto: 0, venda: true, desconto: true, conviteAte: '2026-01-01T00:00:00Z' });
  await expect(page.getByTestId('pl-ia')).toContainText('R$ 79,90'); await expect(page.getByTestId('pl-ia').getByTestId('preco-convite')).toBeVisible();
  await page.getByTestId('ciclo-anual').click();
  await expect(page.getByTestId('pl-ia')).toContainText('R$ 71,91'); await expect(page.getByTestId('pl-ia')).toContainText('R$ 862,92 por ano'); await expect(page.getByTestId('pl-ia').getByTestId('preco-convite')).toContainText('R$ 690,34 no primeiro ano'); await expect(page.getByTestId('pl-gratis')).toContainText('R$ 0');
  await shot(page, 'anual');
  await page.getByTestId('assinar-ia').click(); await expect(page.getByText('R$ 690,34 no primeiro ano e R$ 862,92 por ano depois, cobrados de uma vez no cartão')).toBeVisible();
  await page.getByTestId('confirm-ok').click(); await expect(page).toHaveURL(/pago-assinar-ia-anual$/);
});

test('veio da contratação no site: abre em Planos, no ciclo escolhido, e pede a confirmação uma vez só', async ({ page }) => {
  await abrirPlanos(page, { plano: 'gratis', teto: 0, venda: true });
  await page.addInitScript(() => { (window as any).__RITUAL_TEST_PAGAR = (a: string, p: string, c: string) => `${location.pathname}#/pago-${a}-${p}-${c}`; });
  await page.goto('./?plano=ia_mais&ciclo=anual');
  await expect(page.getByText('R$ 1.294,92 por ano, cobrados de uma vez no cartão')).toBeVisible(); expect(page.url()).not.toContain('plano=');
  await page.getByTestId('confirm-ok').click(); await expect(page).toHaveURL(/pago-assinar-ia_mais-anual$/);
  await page.goto('about:blank'); await page.goto('./'); await expect(page.locator('.app')).toBeVisible(); await page.waitForTimeout(800); expect(page.url()).not.toContain('/planos');
});
test('veio da contratação com a venda fechada: mostra o plano, sem pedir pagamento', async ({ page }) => {
  await abrirPlanos(page, { plano: 'gratis', teto: 0 });
  await page.goto('./?plano=ia_mais&ciclo=anual');
  await expect(page.getByTestId('pl-ia_mais')).toBeInViewport(); await expect(page.getByTestId('pl-ia_mais')).toContainText('R$ 107,91'); await expect(page.getByTestId('confirm-ok')).toHaveCount(0); await expect(page.getByTestId('sem-venda')).toBeAttached();
});
test('veio da contratação ainda nos 14 dias: explica quando a assinatura abre', async ({ page }) => {
  await abrirPlanos(page, { plano: 'convite', venda: true, desconto: true, conviteAte: new Date(Date.now() + 5 * 86_400_000).toISOString() });
  await page.goto('./?plano=ia&ciclo=anual');
  await expect(page.getByTestId('plano-espera')).toBeAttached(); await expect(page.getByTestId('pl-ia')).toContainText('R$ 71,91'); await expect(page.getByTestId('confirm-ok')).toHaveCount(0);
});
test('depois do Carnaval, o anual custa 12 mensalidades e a tela não promete mais os 10%', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-02-10T00:00:01-03:00'));
  await abrirPlanos(page, { plano: 'gratis', teto: 0, venda: true, desconto: true, conviteAte: '2026-01-01T00:00:00Z' }); await page.getByTestId('ciclo-anual').click();
  await expect(page.getByTestId('ciclo-anual')).toHaveText('Anual'); await expect(page.getByTestId('pl-ia')).toContainText('R$ 958,80 por ano'); await expect(page.getByTestId('pl-ia').getByTestId('preco-convite')).toContainText('R$ 767,04 no primeiro ano'); await expect(page.getByTestId('planos-screen')).not.toContainText(/Carnaval|10%/);
});
