// Primeiro uso: o tour do Hoje e a dica da primeira visita a cada área.
import { test, expect, type Page } from '@playwright/test';
import { medirEncaixe } from './fixtures/encaixe';
import { medirContraste } from './fixtures/contraste';
test.use({ storageState: { cookies: [], origins: [] } });

const shot = async (page: Page, n: string) => { if (process.env.SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: `/home/claude/shots/g-${n}.png` }); } };
async function entrar(page: Page, mods: string[], plano = 'convite') {
  await page.clock.setFixedTime(new Date('2026-12-21T10:00:00-03:00'));
  await page.addInitScript((p) => { (window as any).__RITUAL_TEST_RECURSOS = { links: false, convites: false, plano: p, teto: p === 'convite' ? 200 : 0, usos: 0, conviteAte: p === 'convite' ? '2027-01-04T10:00:00-03:00' : undefined, venda: false }; }, plano);
  await page.goto('./'); await page.getByTestId('start-novo').click();
  await page.getByTestId('wz-nome').fill('Alex'); await page.getByTestId('wz-aceite').check(); await page.getByRole('radio', { name: 'Feminino' }).last().click(); await page.getByTestId('wz-seguir').click();
  for (const m of mods) await page.getByTestId(`md-${m}`).click();
  await page.getByTestId('wz-seguir').click(); await page.getByTestId('wz-depois').click();
}
const tour = (page: Page) => page.getByTestId('tour');

for (const [w, h] of [[320, 568], [393, 852], [820, 1180], [1280, 800]]) test(`tour em ${w} x ${h}: cada parada destaca algo visível, com o balão inteiro na tela`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h });
  await entrar(page, ['treino', 'dieta', 'tarefas']);
  await expect(tour(page)).toBeVisible();
  const vistas: string[] = [];
  for (let i = 0; i < 6; i++) {
    const id = (await tour(page).getAttribute('data-parada'))!; vistas.push(id);
    await page.waitForTimeout(500); await shot(page, `${w}-${i + 1}-${id}`);
    const [b, luz] = await Promise.all(['.tour-balao', '.tour-luz'].map(async (x) => (await page.locator(x).boundingBox())!));
    expect(b.x, id).toBeGreaterThanOrEqual(0); expect(b.y, id).toBeGreaterThanOrEqual(0); expect(b.x + b.width, id).toBeLessThanOrEqual(w); expect(b.y + b.height, id).toBeLessThanOrEqual(h);
    expect(luz.width, id).toBeGreaterThan(20); expect(luz.height, id).toBeGreaterThan(20);
    await expect(page.getByTestId('tour-ok')).toBeFocused();
    await page.getByTestId('tour-ok').click();
    if (id === 'configurar') break;
    await expect(tour(page)).not.toHaveAttribute('data-parada', id);
  }
  expect(vistas).toEqual(['semana', 'ia', 'numeros', 'registrar', 'menu', 'configurar']);
  await expect(page.getByTestId('configurar')).toBeVisible(); // a última parada já leva à ação
  await page.goBack(); await expect(page.getByTestId('day-screen')).toBeVisible();
  await page.reload(); await expect(page.getByTestId('day-title')).toBeVisible(); await page.waitForTimeout(1500);
  await expect(tour(page)).toHaveCount(0); // uma vez só
});

test('sai com Pular, com o Voltar do aparelho e com Esc; volta por Ajustes', async ({ page }) => {
  await entrar(page, ['treino', 'tarefas']);
  await page.getByTestId('tour-sair').click(); await expect(tour(page)).toHaveCount(0);
  for (const sair of [() => page.goBack(), () => page.keyboard.press('Escape')]) {
    await page.goto('./#/ajustes'); await page.getByTestId('set-tour').click();
    await expect(tour(page)).toBeVisible(); await sair(); await expect(tour(page)).toHaveCount(0);
    await expect(page.getByTestId('day-screen')).toBeVisible();
  }
  await page.getByTestId('fab').click(); await expect(page.getByTestId('register-sheet')).toBeVisible(); // o app volta a responder
});

test('sem IA no plano, o tour não fala dela', async ({ page }) => {
  await entrar(page, ['tarefas', 'leitura'], 'gratis');
  const ids: string[] = [];
  while (await tour(page).count() || !ids.length) { await expect(tour(page)).toBeVisible(); const id = (await tour(page).getAttribute('data-parada'))!; ids.push(id); if (id === 'configurar') break; await page.getByTestId('tour-ok').click(); await expect(tour(page)).not.toHaveAttribute('data-parada', id); }
  expect(ids).toEqual(['semana', 'registrar', 'menu', 'configurar']);
});

const ROTAS: Record<string, string> = { treino: 'treino', dieta: 'alimentacao', pele: 'cuidados', mente: 'mente', habitos: 'habitos', tarefas: 'listas', pauta: 'pauta', leitura: 'leitura', ciclo: 'ciclo' };
for (const tema of ['claro', 'escuro']) test(`dica em cada área, no tema ${tema}: cabe, destaca o lugar certo e fecha`, async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await entrar(page, Object.keys(ROTAS)); await page.getByTestId('tour-sair').click(); await expect(tour(page)).toHaveCount(0);
  if (tema === 'escuro') { await page.goto('./#/personalizar'); await page.getByRole('radio', { name: 'Escuro' }).click(); await page.waitForTimeout(300); }
  for (const [area, rota] of Object.entries(ROTAS)) {
    await page.goto(`./#/${rota}`);
    // Sem temas escolhidos, a Pauta já diz por onde começar: duas orientações seriam demais.
    if (area === 'pauta') { await expect(page.getByTestId('pauta-screen')).toContainText('Escolha os temas'); await expect(page.getByTestId('dica-pauta')).toHaveCount(0); continue; }
    const dica = page.getByTestId(`dica-${area}`);
    await expect(dica, area).toBeVisible(); await expect(page.locator('[data-guia-alvo]'), area).toHaveCount(1);
    await page.waitForTimeout(400); await shot(page, `dica-${tema}-${area}`);
    expect((await medirEncaixe(page)).filter((x) => /dica|Mostrar/.test(x)), area).toEqual([]);
    expect((await medirContraste(page)).filter((x) => /dica|Mostrar|Comece/.test(x)), area).toEqual([]);
    await dica.getByRole('button', { name: 'Mostrar onde' }).click();
    await expect(page.locator('[data-guia-alvo]')).toBeInViewport();
  }
  await page.goto('./#/leitura'); await page.getByRole('button', { name: 'Fechar a dica' }).click(); await expect(page.getByTestId('dica-leitura')).toHaveCount(0);
  await page.reload(); await expect(page.getByTestId('reading-screen')).toBeVisible(); await expect(page.getByTestId('dica-leitura')).toHaveCount(0);
  // Primeiro registro: a dica cumpriu o papel.
  await page.goto('./#/listas'); await page.getByLabel('Nova tarefa').click(); await page.getByRole('textbox', { name: 'Título' }).fill('Comprar café'); await page.getByTestId('task-save').click();
  await expect(page.getByTestId('dica-tarefas')).toHaveCount(0);
});
