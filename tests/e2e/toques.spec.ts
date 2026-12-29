import { test, expect, type Page } from '@playwright/test';

/** Entra no app com uma IA lenta, que só responde quando o teste manda. */
async function preparar(page: Page, area: string) {
  await page.addInitScript(() => {
    const w = window as any; w.__pedidos = []; w.__soltar = [];
    w.__RITUAL_TEST_AI = (task: string, ctx: any) => { w.__pedidos.push(task + (ctx.etapa ? `:${ctx.etapa}` : '')); return new Promise((r) => w.__soltar.push(() => r(
      task === 'plan_chat' ? { mensagem: 'Antes, uma pergunta.', perguntas: [{ id: 'q', texto: 'Quantas refeições?', opcoes: ['3', '5'] }] }
        : task === 'targets' ? { kcal: 2000, proteina_g: 120, carbo_g: 220, gordura_g: 60, metodo: 'Teste' } : {}))); };
  });
  await page.goto('./'); await page.getByTestId('start-novo').click();
  await page.getByTestId('wz-nome').fill('Alex'); await page.getByTestId('wz-aceite').check();
  const w = page.getByTestId('wizard');
  for (let i = 0; i < 24 && await w.count(); i++) {
    const p = await w.getAttribute('data-passo');
    if (p === 'modulos') await page.getByTestId(`md-${area}`).click();
    await page.getByTestId('wz-seguir').click();
    if (p === 'pronto') break;
    await expect(w).not.toHaveAttribute('data-passo', p!);
  }
  await expect(w).toHaveCount(0);
}
const pedidos = (page: Page, t: string) => page.evaluate((x) => (window as any).__pedidos.filter((p: string) => p.startsWith(x)).length, t);
const soltar = (page: Page) => page.evaluate(() => { (window as any).__soltar.splice(0).forEach((f: any) => f()); });
/** Toques seguidos no mesmo ponto da tela, como um dedo impaciente. */
async function insistir(page: Page, id: string, vezes = 8, pausa = 200) {
  const alvo = page.getByTestId(id); await alvo.scrollIntoViewIfNeeded();
  const b = (await alvo.boundingBox())!;
  for (let i = 0; i < vezes; i++) { await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(pausa); }
}

test('montar a dieta: insistir no botão faz um pedido só, e reabrir continua de onde estava', async ({ page }) => {
  await preparar(page, 'dieta');
  await page.goto('./#/alimentacao/plano');
  await insistir(page, 'ai-build');
  await expect(page.getByTestId('plan-chat')).toBeVisible();
  await expect(page.getByTestId('chat-busy')).toBeVisible();
  expect(await pedidos(page, 'plan_chat')).toBe(1);
  // Fechar pelo X no meio e reabrir: a mesma espera, sem outro pedido.
  await page.getByTestId('plan-chat').getByRole('button', { name: 'Fechar' }).click();
  await page.getByTestId('ai-build').click();
  await expect(page.getByTestId('chat-busy')).toBeVisible();
  await soltar(page);
  await expect(page.getByTestId('chat-question')).toBeVisible();
  expect(await pedidos(page, 'plan_chat')).toBe(1);
  // Respondeu: o fundo volta a fechar, e o Montar também sai uma vez só.
  await insistir(page, 'chat-build', 4, 60);
  await expect(page.getByTestId('chat-busy')).toBeVisible();
  expect(await pedidos(page, 'plan_chat:montar')).toBe(1);
});

test('calcular metas: trava no primeiro toque e solta com a resposta', async ({ page }) => {
  await preparar(page, 'dieta');
  await page.goto('./#/perfil');
  const b = page.getByTestId('targets-calc');
  await b.evaluate((el: HTMLButtonElement) => { for (let i = 0; i < 6; i++) el.click(); });
  await expect(b).toBeDisabled();
  await expect.poll(() => pedidos(page, 'targets')).toBe(1);
  await soltar(page);
  await expect(b).toBeEnabled();
  expect(await pedidos(page, 'targets')).toBe(1);
});
