import { test, expect, type Page } from '@playwright/test';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const prints = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `print${i + 1}.png`, mimeType: 'image/png', buffer: PNG }));
const shot = async (page: Page, n: string) => { if (process.env.SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `/home/claude/shots/tp-${n}.png`, fullPage: true }); } };

async function preparar(page: Page, recursos?: object) {
  await page.addInitScript((rec) => {
    const w = window as any; w.__tasks = [];
    if (rec) w.__RITUAL_TEST_RECURSOS = rec;
    w.__RITUAL_TEST_AI = (task: string, ctx: any) => {
      w.__tasks.push(task);
      if (task === 'plano_ler') return { texto: 'Café da manhã: 2 ovos e 1 banana\nAlmoço: [ilegível]', aviso: '' };
      if (task === 'plan_chat') { w.__ctx = ctx; return ctx.etapa === 'perguntas' ? { mensagem: 'Li o plano.', perguntas: [] } : { mensagem: 'Pronto.', novos_alimentos: [{ nome: 'Ovo teste', tipo: 'Proteína' }], refeicoes: [{ key: 'a', name: 'Café', mealType: 'cafe', items: [{ foodId: 'novo:Ovo teste', portion: 'M' }] }], week: { 1: { cafe: 'a' } }, resumo: 'ok' }; }
      return {};
    };
  }, recursos);
  await page.clock.setFixedTime(new Date('2026-12-21T10:00:00-03:00'));
  await page.goto('./'); await page.getByTestId('start-novo').click();
  await page.getByTestId('wz-nome').fill('Alex'); await page.getByTestId('wz-aceite').check();
}
async function ate(page: Page, alvo: string) {
  const w = page.getByTestId('wizard');
  for (let i = 0; i < 18 && (await w.getAttribute('data-passo')) !== alvo; i++) { const antes = await w.getAttribute('data-passo'); await page.getByTestId('wz-seguir').click(); await expect(w).not.toHaveAttribute('data-passo', antes!); }
}

test('na entrada: escolhe o aplicativo, envia prints com aviso do limite e o plano chega à Dieta', async ({ page }) => {
  await preparar(page);
  await ate(page, 'modulos'); await page.getByTestId('md-dieta').click();
  await ate(page, 'dieta'); await page.getByTestId('ac-dieta-pro').click();
  const tp = page.getByTestId('tp-dieta');
  await tp.getByRole('radio', { name: 'Dietbox' }).click();
  await expect(page.getByTestId('tp-dica-dieta')).toContainText('PDF');
  await page.getByTestId('tp-arquivo-dieta').setInputFiles(prints(12));
  await expect(page.getByTestId('tp-msg-dieta')).toContainText('Ficaram 2 de fora');
  await expect(page.getByTestId('tp-msg-dieta')).toContainText('[ilegível]');
  await expect(page.getByTestId('plano-texto-dieta')).toHaveValue(/2 ovos/);
  await shot(page, 'entrada');
  // Segunda leva entra embaixo, sem apagar a primeira.
  await page.getByTestId('tp-arquivo-dieta').setInputFiles(prints(2));
  await expect(page.getByTestId('tp-msg-dieta')).toContainText('Li 2 arquivos');
  await expect.poll(async () => (await page.getByTestId('plano-texto-dieta').inputValue()).split('2 ovos').length).toBe(3);
  await ate(page, 'pronto'); await page.getByTestId('wz-seguir').click();
  await expect(page.getByTestId('primeiros-passos')).toContainText('Passar sua dieta para o app');
  await page.getByTestId('pp-dieta').click();
  await shot(page, 'dieta-plano');
  await page.getByTestId('plano-abrir-dieta').click();
  await expect(tp.getByRole('radio', { name: 'Dietbox' })).toHaveAttribute('aria-checked', 'true');
  // Outro aplicativo: pergunta qual e guarda.
  await tp.getByRole('radio', { name: 'Outro aplicativo' }).click();
  await page.getByTestId('tp-qual-dieta').fill('App de teste');
  await page.waitForTimeout(900);
  await page.reload();
  await page.getByTestId('plano-abrir-dieta').click();
  await expect(page.getByTestId('tp-qual-dieta')).toHaveValue('App de teste');
});

test('plano sem IA: a cortesia lê, passa para o app e se encerra naquela área', async ({ page }) => {
  await preparar(page, { links: false, convites: false, plano: 'gratis', teto: 0, cortesia: ['treino', 'dieta', 'pele'] });
  await ate(page, 'modulos'); await page.getByTestId('md-dieta').click();
  await ate(page, 'dieta'); await page.getByTestId('ac-dieta-pro').click();
  await expect(page.getByTestId('tp-dieta')).toContainText('Seu plano inclui');
  await page.getByTestId('tp-arquivo-dieta').setInputFiles(prints(1));
  await expect(page.getByTestId('tp-msg-dieta')).toContainText('Li 1 arquivo');
  await ate(page, 'pronto'); await page.getByTestId('wz-seguir').click();
  await page.getByTestId('pp-dieta').click();
  await page.getByTestId('qd-dieta').getByTestId('ai-build').click();
  await page.getByTestId('chat-apply').click();
  await expect(page.getByTestId('plan-chat')).toHaveCount(0);
  const ctx = await page.evaluate(() => (window as any).__ctx);
  expect(ctx.plano_do_profissional.texto).toContain('2 ovos'); expect(ctx.panorama_do_app).toBeUndefined();
  await page.getByTestId('plano-abrir-dieta').click();
  await expect(page.getByTestId('tp-enviar-dieta')).toBeDisabled();
  await expect(page.getByTestId('tp-dieta')).toContainText('já foi usada nesta área');
  await shot(page, 'cortesia-usada');
  expect(await page.evaluate(() => (window as any).__tasks.every((t: string) => ['plano_ler', 'plan_chat'].includes(t)))).toBe(true);
});

test('treino: o aplicativo do treinador e a pele sem pergunta de aplicativo', async ({ page }) => {
  await preparar(page);
  await ate(page, 'modulos'); await page.getByTestId('md-treino').click(); await page.getByTestId('md-pele').click();
  await ate(page, 'treino'); await page.getByTestId('ac-treino-pro').click();
  await page.getByTestId('tp-treino').getByRole('radio', { name: 'MFIT' }).click();
  await expect(page.getByTestId('tp-dica-treino')).toContainText('prints');
  await shot(page, 'treino');
  await ate(page, 'pele'); await page.getByTestId('ac-pele-pro').click();
  await expect(page.getByTestId('tp-pele')).not.toContainText('De onde vem');
  await expect(page.getByTestId('tp-enviar-pele')).toBeEnabled();
});

test('sair da tela durante a leitura não perde o texto; PDF também entra', async ({ page }) => {
  await preparar(page);
  await ate(page, 'modulos'); await page.getByTestId('md-dieta').click();
  await ate(page, 'dieta'); await page.getByTestId('ac-dieta-pro').click();
  await ate(page, 'pronto'); await page.getByTestId('wz-seguir').click();
  await page.evaluate(() => { const w = window as any, f = w.__RITUAL_TEST_AI; w.__RITUAL_TEST_AI = (t: string, c: any) => (t === 'plano_ler' ? new Promise((ok) => { w.__solta = () => ok(f(t, c)); }) : f(t, c)); });
  await page.getByTestId('pp-dieta').click();
  await page.getByTestId('plano-abrir-dieta').click();
  await page.getByTestId('tp-arquivo-dieta').setInputFiles({ name: 'plano.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 teste') });
  await page.waitForFunction(() => !!(window as any).__solta);
  await page.getByTestId('bn-hoje').click();
  await expect(page.getByTestId('day-screen')).toBeVisible();
  await page.evaluate(() => (window as any).__solta());
  await expect(page.getByTestId('primeiros-passos')).toContainText('Passar sua dieta para o app');
});
