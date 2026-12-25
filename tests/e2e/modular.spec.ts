import { test, expect, type Page } from '@playwright/test';

const HOJE = '2026-12-21T10:00:00-03:00';
async function abrir(page: Page) { await page.clock.setFixedTime(new Date(HOJE)); await page.goto('./'); await page.getByTestId('start-novo').click(); }
async function comecar(page: Page, mods: string[], antes?: () => Promise<void>) {
  await abrir(page);
  await page.getByTestId('wz-nome').fill('Alex');
  await page.getByTestId('wz-seguir').click();
  await expect(page.getByTestId('wz-seguir')).toBeDisabled();
  for (const m of mods) await page.getByTestId(`md-${m}`).click();
  await page.getByTestId('wz-seguir').click();
  await antes?.();
}
const shot = async (page: Page, n: string) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `/home/claude/shots/m-${n}.png`, fullPage: true }); } };

test('só dieta e notícias: o app se monta em volta disso', async ({ page }) => {
  await comecar(page, ['dieta', 'pauta'], async () => {
    await expect(page.getByTestId('ac-treino-pro')).toHaveCount(0);
    await page.getByTestId('ac-dieta-pro').click();
    await shot(page, 'wz-planos');
    await page.getByTestId('wz-seguir').click();
    await page.getByTestId('pal-mar').click();
    await expect(page.locator('html')).toHaveAttribute('data-paleta', 'mar');
    await shot(page, 'wz-cores');
  });
  await page.getByTestId('wz-seguir').click();
  await expect(page.getByTestId('day-title')).toContainText('Alex');
  await shot(page, 'hoje-dieta');
  await expect(page.getByTestId('bn-dieta')).toBeVisible();
  await expect(page.getByTestId('bn-pauta')).toBeVisible();
  await expect(page.getByTestId('bn-treino')).toHaveCount(0);
  await expect(page.getByTestId('timeline')).toContainText('Almoço');
  await expect(page.getByTestId('timeline')).not.toContainText('Rotina da manhã');
  await expect(page.getByTestId('timeline')).not.toContainText('Fechar o dia');
  await expect(page.getByTestId('primeiros-passos')).toContainText('Contar sobre seu corpo');
  await page.getByTestId('nav-menu').click();
  await expect(page.getByTestId('dr-alimentacao')).toBeVisible();
  await expect(page.getByTestId('dr-treino')).toHaveCount(0);
  await page.getByRole('button', { name: 'Fechar menu' }).click();
  await page.getByTestId('fab').click();
  await expect(page.getByTestId('reg-meal')).toBeVisible();
  await expect(page.getByTestId('register-sheet')).not.toContainText('Ritual da manhã');
  await shot(page, 'registrar-dieta');
  // Link antigo para uma área desligada explica e deixa ligar; a cor continua depois de recarregar.
  await page.goto('./#/treino');
  await expect(page.getByTestId('modulo-desligado')).toBeVisible();
  await page.getByTestId('modulo-ligar').click();
  await expect(page.getByTestId('training-tab')).toBeVisible();
  await expect(page.getByTestId('bn-treino')).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-paleta', 'mar');
});

test('só rastrear: criar um rastreador e registrar pelo Hoje', async ({ page }) => {
  await comecar(page, ['habitos']);
  await page.getByTestId('wz-seguir').click(); // sem plano a definir, pula direto para as cores
  await shot(page, 'hoje-rastrear-vazio');
  await page.getByTestId('pp-habitos').click();
  await page.getByTestId('rk-novo').click();
  await page.getByRole('button', { name: 'Dor de cabeça' }).click();
  await shot(page, 'rastreador-novo');
  await page.getByTestId('rk-criar').click();
  await expect(page.getByTestId('rk-Dor de cabeça')).toBeVisible();
  await page.getByTestId('bn-hoje').click();
  await page.getByTestId('rk-Dor de cabeça').getByRole('radio', { name: '4' }).click();
  await expect(page.getByTestId('rk-Dor de cabeça')).toContainText('4 de 10');
  await shot(page, 'hoje-rastrear');
  await page.reload();
  await expect(page.getByTestId('rk-Dor de cabeça')).toContainText('4 de 10');
  await page.goto('./#/habitos');
  await shot(page, 'habitos');
});

test('plano do treinador vai para a IA como está; dia leve encolhe o Hoje', async ({ page }) => {
  await page.addInitScript(() => { (window as any).__RITUAL_TEST_AI = (task: string, ctx: any) => { (window as any).__ctx = ctx; (window as any).__task = task; return task === 'plan_chat' ? { mensagem: 'Li o plano do seu treinador.', perguntas: [{ id: 'q1', texto: 'Quarta é descanso?', opcoes: ['Sim', 'Não'] }] } : {}; }; });
  await comecar(page, ['treino', 'dieta', 'pele', 'mente', 'habitos', 'tarefas'], async () => { await page.getByTestId('ac-treino-pro').click(); await page.getByTestId('ac-pele-livre').click(); await page.getByTestId('wz-seguir').click(); });
  await page.getByTestId('wz-seguir').click();
  await expect(page.getByTestId('day-screen')).toBeVisible();
  await shot(page, 'hoje-completo');
  await page.goto('./#/treino/plano');
  await page.getByTestId('plano-abrir-treino').click();
  await page.getByTestId('plano-texto-treino').fill('Segunda: agachamento 4x6. Terça: corrida leve de 40 min.');
  await page.waitForTimeout(900);
  await shot(page, 'plano-treinador');
  await page.getByTestId('qd-treino').getByTestId('ai-build').click();
  await expect(page.getByTestId('chat-log')).toContainText('Li o plano do seu treinador');
  expect(await page.evaluate(() => (window as any).__ctx.plano_do_profissional.texto)).toContain('agachamento 4x6');
  // Quem só registra cuidados não recebe convite para montar rotina.
  await page.goto('./#/cuidados/rotina');
  await expect(page.getByTestId('qd-pele')).toContainText('Só registrar');
  await expect(page.getByTestId('ai-build')).toHaveCount(0);
  await page.goto('./#/');
  await page.getByTestId('fab').click();
  await page.getByTestId('reg-leve').click();
  await expect(page.getByTestId('dia-leve')).toBeVisible();
  await expect(page.getByTestId('today-stats')).toHaveCount(0);
  await shot(page, 'dia-leve');
  await page.getByRole('button', { name: 'Voltar ao normal' }).click();
  await expect(page.getByTestId('today-stats')).toBeVisible();
});

test('registrar numa frase: confere, tira o que não quer e grava', async ({ page }) => {
  await page.addInitScript(() => { (window as any).__RITUAL_TEST_AI = (task: string, ctx: any) => task === 'captura' ? { registros: [{ tipo: 'agua', ml: 500 }, { tipo: 'refeicao', refeicao: 'almoco', itens: [{ alimento_id: null, nome: 'Arroz com feijão', tipo: 'Cereais', gramas: 250, por_100g: { kcal: 120, p: 4, c: 22, g: 1 } }] }, { tipo: 'tarefa', titulo: 'Ligar para o contador', data: '2026-12-22', hora: '10:00' }] } : {}; });
  await comecar(page, ['dieta', 'tarefas'], async () => { await page.getByTestId('wz-seguir').click(); });
  await page.getByTestId('wz-seguir').click();
  await page.getByTestId('fab').click();
  await page.getByTestId('captura-texto').fill('almocei arroz com feijão, bebi meio litro de água e amanhã às 10 ligo para o contador');
  await page.getByTestId('captura-enviar').click();
  await expect(page.getByTestId('captura-lista')).toContainText('Arroz com feijão 250 g (estimado)');
  await shot(page, 'captura');
  await page.getByRole('button', { name: 'Tirar Ligar para o contador' }).click();
  await page.getByTestId('captura-ok').click();
  await expect(page.getByTestId('today-stats')).toContainText('500');
  await expect(page.getByTestId('today-stats')).toContainText('300');
  await page.goto('./#/listas');
  await expect(page.getByTestId('lists-screen')).not.toContainText('contador');
});

test('integrações: agenda no Hoje, Hevy sem duplicar, erro claro e histórico de dieta', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).__RITUAL_TEST_CONEXOES = (a: string, b: any) => {
      if (a === 'conectar') return b.chave.includes('errada') ? { error: 'O Hevy recusou a chave. Ela exige a assinatura Hevy Pro.' } : { ok: true, nome: 'Pessoal' };
      if (a === 'agenda') return { eventos: [{ id: 'e1', titulo: 'Consulta com fisioterapeuta', inicio: '2026-12-21T17:00:00Z', fim: '2026-12-21T18:00:00Z' }, { id: 'e2', titulo: 'Feriado local', inicio: '2026-12-21', fim: '2026-12-22', diaTodo: true }] };
      if (a === 'hevy') return { treinos: [{ id: 'h1', title: 'Treino A', start_time: '2026-12-21T11:00:00Z', end_time: '2026-12-21T11:45:00Z', exercises: [{ title: 'Supino', sets: [{ type: 'normal', weight_kg: 40, reps: 10 }] }] }] };
      return { ok: true };
    };
  });
  await comecar(page, ['treino', 'dieta', 'tarefas'], async () => { await page.getByTestId('wz-seguir').click(); });
  await page.getByTestId('wz-seguir').click();
  await expect(page.getByTestId('day-screen')).toBeVisible();
  await page.goto('./#/integracoes');
  await shot(page, 'integracoes');
  await page.getByTestId('ig-hevy').getByRole('button').first().click();
  await page.getByTestId('ig-chave-hevy').fill('chave-errada-1234');
  await page.getByTestId('ig-conectar-hevy').click();
  await expect(page.locator('.toasts')).toContainText('recusou a chave');
  await page.getByTestId('ig-chave-hevy').fill('chave-certa-12345');
  await page.getByTestId('ig-conectar-hevy').click();
  await expect(page.getByTestId('ig-hevy')).toContainText('Conectado');
  await page.getByTestId('ig-hevy').getByRole('button', { name: 'Atualizar agora' }).click();
  await expect(page.locator('.toasts')).toContainText('Nenhum treino novo');
  await page.getByTestId('ig-agenda').getByRole('button').first().click();
  await page.getByTestId('ig-chave-agenda').fill('https://calendar.google.com/calendar/ical/teste/basic.ics');
  await page.getByTestId('ig-conectar-agenda').click();
  await expect(page.getByTestId('ig-agenda')).toContainText('Conectado');
  await shot(page, 'integracoes-abertas');
  await page.getByTestId('ig-csv-input').setInputFiles({ name: 'd.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Meal,Calories,Protein (g)\n2026-12-20,Lunch,640,35\n') });
  await expect(page.locator('.toasts')).toContainText('1 refeição importada');
  await page.goto('./#/');
  await expect(page.getByTestId('timeline')).toContainText('Consulta com fisioterapeuta');
  await expect(page.getByTestId('timeline')).toContainText('Feriado local');
  await expect(page.getByTestId('timeline').getByText('Musculação')).toHaveCount(1);
  await shot(page, 'hoje-agenda');
});

test('pessoa nova: Hoje abre do topo e sem clima de uma cidade que ela não disse', async ({ page }) => {
  const clima: string[] = [];
  await page.route('**/api.open-meteo.com/**', (r) => { clima.push(r.request().url()); return r.abort(); });
  await comecar(page, ['treino', 'pele']);
  await page.getByTestId('wz-seguir').click();
  await page.evaluate(() => window.scrollTo(0, 9999));
  await page.getByTestId('wz-seguir').click();
  await expect(page.getByTestId('day-title')).toContainText('Alex');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.waitForTimeout(800);
  expect(clima).toEqual([]);
});
