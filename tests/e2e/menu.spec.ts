// Menu recolhível e a junção das páginas: nada pode ter ficado sem caminho.
import { test, expect, type Page } from '@playwright/test';

async function abrir(page: Page) {
  await page.clock.setFixedTime(new Date('2026-12-21T10:00:00-03:00'));
  await page.goto('./');
  await page.getByTestId('start-novo').click();
  await page.getByTestId('wz-nome').fill('Alex');
  await page.getByRole('radiogroup', { name: 'Sexo biológico' }).getByRole('radio', { name: 'Feminino' }).click();
  await page.getByTestId('wz-aceite').check();
  const w = page.getByTestId('wizard');
  for (let i = 0; i < 20; i++) {
    const passo = await w.getAttribute('data-passo');
    if (passo === 'modulos') for (const m of ['treino', 'dieta', 'pele', 'habitos', 'tarefas', 'ciclo']) {
      const b = page.getByTestId(`md-${m}`);
      if ((await b.count()) && (await b.getAttribute('aria-pressed')) !== 'true') await b.click();
    }
    await page.getByTestId('wz-seguir').click();
    if (passo === 'pronto') break;
    await expect(w).not.toHaveAttribute('data-passo', passo!);
  }
  await expect(page.getByTestId('day-screen')).toBeVisible();
}
const shot = async (page: Page, n: string) => { if (process.env.SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `/home/claude/shots/menu-${n}.png` }); } };

test('Áreas fica aberta; Organizar e Você abrem um por vez', async ({ page }) => {
  await abrir(page);
  await page.getByTestId('nav-menu').click();
  await expect(page.getByTestId('dr-treino')).toBeVisible();
  await expect(page.getByTestId('dr-listas')).toHaveCount(0);
  await expect(page.getByTestId('dr-perfil')).toHaveCount(0);
  await expect(page.getByTestId('dr-ajustes')).toBeVisible();
  await shot(page, 'fechado');
  await page.getByTestId('dr-grupo-1').click();
  await expect(page.getByTestId('dr-listas')).toBeVisible();
  await page.getByTestId('dr-grupo-2').click();
  await expect(page.getByTestId('dr-perfil')).toBeVisible();
  await expect(page.getByTestId('dr-listas')).toHaveCount(0);
  for (const id of ['dr-informacoes', 'dr-personalizar', 'dr-integracoes', 'dr-planos']) await expect(page.getByTestId(id)).toHaveCount(0);
  await shot(page, 'voce');
  // O grupo da tela atual já vem aberto.
  await page.getByTestId('dr-perfil').click();
  await page.evaluate(() => { window.location.hash = '#/'; });
  await page.evaluate(() => { window.location.hash = '#/listas'; });
  await page.getByTestId('nav-menu').click();
  await expect(page.getByTestId('dr-listas')).toBeVisible();
  await expect(page.getByTestId('dr-perfil')).toHaveCount(0);
});

test('o que saiu do menu continua em Ajustes e o resumo mora no Perfil', async ({ page }) => {
  await abrir(page);
  for (const [botao, tela] of [['set-personalizar', 'personalizar-screen'], ['set-integracoes', 'integracoes-screen']]) {
    await page.evaluate(() => { window.location.hash = '#/ajustes'; });
    await page.getByTestId(botao).click();
    await expect(page.getByTestId(tela)).toBeVisible();
  }
  // Link antigo de Suas informações abre o Perfil já no resumo.
  await page.evaluate(() => { window.location.hash = '#/informacoes'; });
  await expect(page.getByTestId('profile-screen')).toBeVisible();
  await expect(page.getByTestId('informacoes')).toBeVisible();
  await shot(page, 'perfil');
  // Atalhos que apontam para o próprio Perfil abrem a seção certa.
  for (const [linha, secao] of [['cidade', 'sobre'], ['corpo', 'corpo-base'], ['treino', 'treino'], ['dieta', 'alimentacao'], ['pele', 'pele']]) {
    await page.getByTestId(`inf-${linha}`).click();
    await expect(page.locator(`#${secao} > .fold-head`)).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator(`#${secao}`)).toBeInViewport();
  }
  // Segundo toque no mesmo atalho, depois de fechar a seção: abre de novo.
  await page.locator('#pele > .fold-head').click();
  await page.getByTestId('inf-pele').click();
  await expect(page.locator('#pele > .fold-head')).toHaveAttribute('aria-expanded', 'true');
});

test('Indicadores abre a tela e também os atalhos diretos', async ({ page }) => {
  await abrir(page);
  await page.getByTestId('nav-menu').click();
  await page.getByTestId('dr-grupo-1').click();
  await expect(page.getByTestId('dr-ciclo')).toHaveCount(0);
  await page.getByTestId('dr-atalhos').click();
  for (const id of ['dr-semana', 'dr-evolucao', 'dr-peso', 'dr-ciclo']) await expect(page.getByTestId(id)).toBeVisible();
  await shot(page, 'atalhos');
  await page.getByTestId('dr-ciclo').click();
  await expect(page.getByTestId('cycle-screen')).toBeVisible();
  for (const [aba, n] of [['ciclo', 'ciclo'], ['peso', 'peso'], ['evolucao', 'evolucao'], ['semana', 'semana'], ['indicadores', 'geral']]) {
    await page.getByTestId(`ind-tab-${aba}`).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Indicadores');
    await expect(page.getByTestId(`ind-tab-${aba}`)).toHaveAttribute('aria-current', 'page');
    await shot(page, `aba-${n}`);
  }
});
