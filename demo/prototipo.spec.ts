import { test, expect, type Page } from '@playwright/test';

// Sem rede externa, como no visor do protótipo; a IA é trocada por uma resposta pronta que guarda o pedido.
async function preparar(page: Page, ia = true) {
  const erros: string[] = [];
  page.on('pageerror', (e) => erros.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
  await page.route((u) => u.hostname !== 'localhost', (r) => { erros.push(`rede: ${r.request().url()}`); return r.abort(); });
  if (ia) await page.addInitScript(() => {
    (window as any).pedidos = [];
    (window as any).claude = { use: async () => async (texto: string) => { (window as any).pedidos.push(texto); return { text: '{"itens":[{"tipo":"agua","ml":500}]}' }; } };
  });
  await page.goto('./');
  return erros;
}
const foto = async (page: Page, n: string) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); } };

async function passos(page: Page, mods: string[], no: Record<string, () => Promise<void>> = {}) {
  const w = page.getByTestId('wizard');
  await page.getByTestId('wz-nome').fill('Alex'); await page.getByTestId('wz-aceite').check();
  if (mods.includes('ciclo')) await page.getByRole('radio', { name: 'Feminino' }).last().click(); // o ciclo só é oferecido a mulheres
  for (let i = 1; i < 16; i++) {
    const passo = (await w.getAttribute('data-passo'))!;
    if (passo === 'modulos') for (const m of mods) await page.getByTestId(`md-${m}`).click();
    await no[passo]?.();
    await foto(page, `p${String(i).padStart(2, '0')}-${passo}`);
    await page.getByTestId('wz-seguir').click();
    if (passo === 'pronto') break;
    await expect(w).not.toHaveAttribute('data-passo', passo);
  }
  await expect(page.getByTestId('day-title')).toContainText('Alex');
}

test('primeiro acesso com conta, do login ao Hoje, e recomeçar do zero', async ({ page }) => {
  const erros = await preparar(page);
  await expect(page.getByTestId('onboarding')).toBeVisible();
  await foto(page, '1-inicio');
  await page.getByRole('button', { name: 'Entrar com Google' }).click();
  await foto(page, '1b-login');
  await page.getByTestId('login-sim').click();
  await expect(page.getByTestId('wizard')).toBeVisible();
  await passos(page, ['treino', 'dieta', 'pauta', 'tarefas', 'ciclo'], {
    pauta: async () => { await page.getByRole('button', { name: 'Ciência' }).click(); },
    conexoes: async () => { await page.getByTestId('ig-google').getByRole('button').first().click(); await page.getByTestId('ig-google-conectar').click(); await page.getByTestId('login-sim').click(); await expect(page.getByTestId('ig-google')).toContainText('Desconectar'); }
  });
  await foto(page, '6-hoje');
  // A Pauta já vem com o tema escolhido, sem ela pedir.
  await page.getByTestId('bn-pauta').or(page.getByTestId('nav-menu')).first().click();
  if (await page.getByTestId('dr-pauta').isVisible()) await page.getByTestId('dr-pauta').click();
  await expect(page.getByText('Exemplo de notícia sobre Ciência').first()).toBeVisible({ timeout: 25000 });
  await foto(page, '8-pauta');
  // Continua logada e montada ao reabrir.
  await page.reload();
  await expect(page.getByTestId('day-title')).toContainText('Alex');
  await page.waitForTimeout(2500);
  // Recomeçar pede dois toques e volta para a primeira tela.
  await page.locator('#faixa button').click();
  await expect(page.getByTestId('day-title')).toBeVisible();
  await page.locator('#faixa button').click();
  await expect(page.getByTestId('onboarding')).toBeVisible();
  expect(erros).toEqual([]);
});

test('a IA recebe as instruções do servidor com as escolhas da pessoa', async ({ page }) => {
  await preparar(page);
  await page.getByRole('button', { name: 'Entrar com Google' }).click();
  await page.getByTestId('login-sim').click();
  await passos(page, ['treino', 'dieta']);
  await page.waitForTimeout(1500);
  await page.getByTestId('fab').click();
  await page.getByTestId('captura-texto').fill('bebi 500 ml de água');
  await page.getByTestId('captura-enviar').click();
  const pedido = () => page.evaluate(() => (window as any).pedidos.find((x: string) => x.includes('bebi 500 ml')) ?? '');
  await expect.poll(pedido).not.toBe('');
  const p: string = await pedido();
  expect(p).toContain('Tratamento: sem marcar gênero.');
  expect(p).toContain('Módulos que ela desligou');
  await foto(page, '7-frase');
});

test('começar sem conta também funciona', async ({ page }) => {
  await preparar(page, false);
  await page.getByTestId('start-novo').click();
  await passos(page, ['habitos']);
});
