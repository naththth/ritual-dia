import { test, expect, type Page } from '@playwright/test';

const HOJE = '2026-12-21T10:00:00-03:00';
async function abrir(page: Page) { await page.clock.setFixedTime(new Date(HOJE)); await page.goto('./'); await page.getByTestId('start-novo').click(); }
/** Avança até a tela pedida da entrada (ou até o Hoje, sem alvo). */
async function ate(page: Page, alvo?: string) {
  for (let i = 0; i < 18; i++) {
    const w = page.getByTestId('wizard');
    if (alvo && (await w.getAttribute('data-passo')) === alvo) return;
    const antes = await w.getAttribute('data-passo');
    if (antes === 'pauta' && await page.getByTestId('wz-seguir').isDisabled()) await page.getByRole('button', { name: 'Ciência' }).click(); // a Pauta exige um tema
    await page.getByTestId('wz-seguir').click();
    if (antes === 'pronto') { await expect(page.getByTestId('day-screen')).toBeVisible(); return; }
    await expect(w).not.toHaveAttribute('data-passo', antes!);
  }
}
async function comecar(page: Page, mods: string[], antes?: () => Promise<void>) {
  await abrir(page);
  await page.getByTestId('wz-nome').fill('Alex'); await page.getByTestId('wz-aceite').check();
  await ate(page, 'modulos');
  await expect(page.getByTestId('wz-seguir')).toBeDisabled();
  for (const m of mods) await page.getByTestId(`md-${m}`).click();
  await antes?.();
  await ate(page);
}
const shot = async (page: Page, n: string) => { if (process.env.SHOTS) { await page.waitForTimeout(1000); await page.screenshot({ path: `/home/claude/shots/m-${n}.png`, fullPage: true }); } };

test('só dieta e notícias: o app se monta em volta disso', async ({ page }) => {
  await comecar(page, ['dieta', 'pauta'], async () => {
    await ate(page, 'dieta');
    await expect(page.getByTestId('ac-treino-pro')).toHaveCount(0);
    await page.getByTestId('ac-dieta-pro').click();
    await shot(page, 'wz-planos');
    await ate(page, 'cores');
    await page.getByTestId('pal-mar').click();
    await expect(page.locator('html')).toHaveAttribute('data-paleta', 'mar');
    await shot(page, 'wz-cores');
  });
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
  await expect(page.getByTestId('register-sheet')).not.toContainText('Rittu da manhã');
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

test('plano do treinador vai para a IA como está', async ({ page }) => {
  await page.addInitScript(() => { (window as any).__RITUAL_TEST_AI = (task: string, ctx: any) => { (window as any).__ctx = ctx; (window as any).__task = task; return task === 'plan_chat' ? { mensagem: 'Li o plano do seu treinador.', perguntas: [{ id: 'q1', texto: 'Quarta é descanso?', opcoes: ['Sim', 'Não'] }] } : {}; }; });
  await comecar(page, ['treino', 'dieta', 'pele', 'mente', 'habitos', 'tarefas'], async () => { await ate(page, 'treino'); await page.getByTestId('ac-treino-pro').click(); await ate(page, 'pele'); await page.getByTestId('ac-pele-livre').click(); });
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
});

test('registrar numa frase: confere, tira o que não quer e grava', async ({ page }) => {
  await page.addInitScript(() => { (window as any).__RITUAL_TEST_AI = (task: string, ctx: any) => task === 'captura' ? { registros: [{ tipo: 'agua', ml: 500 }, { tipo: 'refeicao', refeicao: 'almoco', itens: [{ alimento_id: null, nome: 'Arroz com feijão', tipo: 'Cereais', gramas: 250, por_100g: { kcal: 120, p: 4, c: 22, g: 1 } }] }, { tipo: 'tarefa', titulo: 'Ligar para o contador', data: '2026-12-22', hora: '10:00' }] } : {}; });
  await comecar(page, ['dieta', 'tarefas']);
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
  await comecar(page, ['treino', 'dieta', 'tarefas']);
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
  await comecar(page, ['treino', 'pele'], async () => { await ate(page, 'pronto'); await page.evaluate(() => window.scrollTo(0, 9999)); });
  await expect(page.getByTestId('day-title')).toContainText('Alex');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.waitForTimeout(800);
  expect(clima).toEqual([]);
});

test('entrada completa: cada resposta chega no lugar certo e nada fica para procurar', async ({ page }) => {
  await abrir(page);
  await page.getByTestId('wz-nome').fill('Alex'); await page.getByTestId('wz-aceite').check();
  // Cidade só vale escolhida da lista: nome inventado não passa.
  await page.getByTestId('wz-cidade').fill('coolritiba');
  await expect(page.getByText('Nenhuma cidade com esse nome no Brasil')).toBeVisible();
  await expect(page.getByTestId('wz-seguir')).toBeDisabled();
  await page.getByTestId('wz-nome').click();
  await expect(page.getByText('Escolha a cidade na lista. "coolritiba" não foi guardada.')).toBeVisible();
  await expect(page.getByTestId('wz-cidade')).toHaveValue('');
  await page.getByTestId('wz-cidade').fill('recif');
  await shot(page, 'j-cidade');
  await page.getByRole('option', { name: /Recife\s*PE/ }).click();
  await expect(page.getByTestId('wz-cidade')).toHaveValue('Recife, PE');
  // Ciclo só aparece para mulheres, e some na hora se a resposta mudar.
  await page.getByRole('radiogroup', { name: 'Sexo biológico' }).getByRole('radio', { name: 'Masculino' }).click();
  await ate(page, 'modulos');
  await expect(page.getByTestId('md-treino')).toBeVisible();
  await expect(page.getByTestId('md-ciclo')).toHaveCount(0);
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  await page.getByRole('radiogroup', { name: 'Sexo biológico' }).getByRole('radio', { name: 'Feminino' }).click();
  await ate(page, 'modulos');
  for (const m of ['treino', 'dieta', 'pele', 'mente', 'habitos', 'tarefas', 'pauta', 'carreira', 'leitura', 'ciclo']) await page.getByTestId(`md-${m}`).click();
  await shot(page, 'j-modulos'); await ate(page, 'corpo');
  await expect(page.getByTestId('wz-area')).toContainText('Configurando as áreas');
  await expect(page.getByTestId('wz-vale')).toHaveText('Vale só para Treino e Dieta.');
  await expect(page.getByLabel('Altura')).toHaveAttribute('type', 'tel');
  await page.getByLabel('Altura').fill('170'); await page.getByLabel('Peso').fill('65,5'); await page.getByLabel('Ano de nascimento').fill('1990');
  await page.getByRole('radio', { name: /^Manter/ }).click();
  await shot(page, 'j-corpo');
  // Fechar no meio não perde nada: volta na mesma tela, com as respostas.
  await page.waitForTimeout(300);
  await page.reload();
  await expect(page.getByTestId('wizard')).toHaveAttribute('data-passo', 'corpo');
  await expect(page.getByLabel('Altura')).toHaveValue('170');
  await ate(page, 'treino');
  await page.getByRole('button', { name: 'Musculação', exact: true }).click();
  await page.getByTestId('esporte-busca').fill('bjj'); await page.getByRole('button', { name: 'Jiu-jitsu' }).click();
  await page.getByTestId('esporte-busca').fill('bocha'); await page.getByTestId('esporte-novo').click();
  await page.getByRole('button', { name: 'Corrida', exact: true }).click(); await page.getByRole('button', { name: 'Tirar Corrida' }).click();
  await expect(page.locator('.esp-tag')).toHaveText(['Musculação', 'Jiu-jitsu', 'Bocha']);
  await page.getByRole('button', { name: 'seg' }).click(); await page.getByRole('button', { name: 'qua' }).click(); await page.getByRole('radio', { name: '45 min' }).click();
  await shot(page, 'j-treino');
  await ate(page, 'dieta'); await page.getByRole('button', { name: 'Sem lactose' }).click(); await shot(page, 'j-dieta');
  await ate(page, 'pele'); await page.getByRole('radio', { name: 'Mista' }).click(); await shot(page, 'j-pele');
  await ate(page, 'ciclo'); await page.getByTestId('wz-ciclo').fill('2026-12-10'); await shot(page, 'j-ciclo');
  await ate(page, 'sono'); await page.getByLabel('Horário de acordar').fill('0630'); await page.getByLabel('Horário de acordar').blur();
  await expect(page.getByTestId('wz-deitar')).toContainText('22:15'); await shot(page, 'j-sono');
  await ate(page, 'habitos'); await page.getByRole('button', { name: 'Meditação' }).click(); await shot(page, 'j-habitos');
  await ate(page, 'trabalho'); await page.getByTestId('wz-trabalho').fill('Loja Teste'); await shot(page, 'j-trabalho'); await ate(page, 'leitura'); await expect(page.getByTestId('wz-vale')).toHaveText('Vale só para Leitura.'); await page.getByRole('radio', { name: '12', exact: true }).click(); await shot(page, 'j-leitura');
  await ate(page, 'pauta'); await page.getByRole('button', { name: 'Ciência' }).click(); await page.getByLabel('Outros temas').fill('vinhos'); await shot(page, 'j-pauta');
  await ate(page, 'pronto');
  const inf = page.getByTestId('informacoes');
  for (const t of ['Recife, PE', '170 cm - 65,5 kg - Manter', 'seg, qua - 45 min - Musculação, Jiu-jitsu, Bocha', 'Sem lactose', 'Mista', 'Última menstruação', 'Acordar às 06:30', '1 item', 'Loja Teste', '12 livros por ano', '2 temas, pronta às 06:30']) await expect(inf).toContainText(t);
  await expect(page.getByTestId('inf-conexoes')).toContainText('Nenhum por enquanto');
  await shot(page, 'j-pronto');
  await ate(page);
  await shot(page, 'j-hoje');
  // No Hoje sobra só o que depende de conta ou de conversa; a lista continua no menu e leva ao lugar certo.
  await expect(page.getByTestId('primeiros-passos')).not.toContainText('Contar sobre seu corpo');
  await page.getByTestId('nav-menu').click();
  await page.getByTestId('dr-grupo-2').click();
  await page.getByTestId('dr-perfil').click();
  await page.getByTestId('resumo').getByRole('button', { name: /O que o app sabe/ }).click();
  await page.getByTestId('inf-ciclo').click();
  await expect(page.getByText('Última menstruação').or(page.getByText(/dia 12/i)).first()).toBeVisible();
  await page.goto('./#/pauta/ajustes');
  await expect(page.getByTestId('pauta-settings')).toContainText('vinhos');
});

test('na entrada, a Pauta só avança com pelo menos um tema marcado', async ({ page }) => {
  await comecar(page, ['pauta'], async () => {
    await ate(page, 'pauta');
    await expect(page.getByTestId('wz-seguir')).toBeDisabled();
    await page.getByRole('button', { name: 'Ciência' }).click();
    await expect(page.getByTestId('wz-seguir')).toBeEnabled();
    await page.getByRole('button', { name: 'Ciência' }).click(); // desmarcar volta a travar
    await expect(page.getByTestId('wz-seguir')).toBeDisabled();
    await page.getByLabel('Outros temas').fill('vinhos'); // um tema próprio também vale
    await expect(page.getByTestId('wz-seguir')).toBeEnabled();
  });
  await page.getByTestId('bn-pauta').click();
  await expect(page.getByTestId('pauta-temas')).toHaveCount(0);
});

test('quem já usava o app encontra os rastreadores no Hoje e no menu', async ({ page }) => {
  await comecar(page, ['habitos']);
  // Conta antiga: nunca passou pela entrada.
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const st = db.transaction('records', 'readwrite').objectStore('records');
    const g = st.get('settings');
    await new Promise((r) => { g.onsuccess = r; });
    const { setup, ...resto } = g.result; void setup;
    await new Promise((r) => { st.put(resto).onsuccess = r; });
  });
  await page.reload();
  await expect(page.getByTestId('rastreadores-sugestao')).toBeVisible();
  await shot(page, 'rastreadores-sugestao');
  await page.getByTestId('rk-ideias').getByRole('button', { name: 'Tempo de tela' }).click();
  await expect(page.getByTestId('rastreadores-hoje')).toContainText('Tempo de tela');
  await page.getByTestId('nav-menu').click();
  await page.getByTestId('dr-grupo-1').click();
  await page.getByTestId('dr-rastreadores').click();
  await expect(page.getByTestId('rastreadores-screen')).toContainText('Tempo de tela');
});

test('pedido barrado ao montar o plano não cria rascunho vazio', async ({ page }) => {
  await page.addInitScript(() => { (window as any).__RITUAL_TEST_AI = (task: string, ctx: any) => task === 'plan_chat' ? (ctx.etapa === 'perguntas' ? { mensagem: 'Vamos lá.', perguntas: [{ id: 'q1', texto: 'Quantas refeições?', opcoes: ['3', '4'] }] } : { mensagem: 'Receita com modo de preparo eu não faço.', guarda: true, acoes: [], perguntas: [], alteracoes: null }) : {}; });
  await comecar(page, ['dieta']);
  await page.goto('./#/alimentacao/plano');
  await page.getByTestId('ai-build').click();
  await page.getByRole('button', { name: '3', exact: true }).click();
  await page.getByTestId('chat-build').click();
  await expect(page.getByTestId('chat-log')).toContainText('Receita com modo de preparo eu não faço');
  await expect(page.getByTestId('chat-draft')).toHaveCount(0);
});

test('dieta montada pela IA sem o domingo: o dia é completado antes do rascunho e vai para o plano', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).__RITUAL_TEST_AI = (task: string, ctx: any) => {
      if (task !== 'plan_chat') return {};
      if (ctx.etapa === 'perguntas') return { mensagem: 'Vamos lá.', perguntas: [{ id: 'q1', texto: 'Quantas refeições?', opcoes: ['3', '4'] }] };
      if (ctx.etapa === 'ajustar') return { mensagem: 'Domingo livre.', alteracoes: { week: { 7: {} } }, nao_segui: [] };
      (window as any).__regra = ctx.regra_da_semana;
      const m = (key: string, name: string) => ({ key, name, mealType: 'almoco', items: [{ foodId: 'novo:Arroz teste', portion: 'M' }] });
      return { mensagem: 'Pronto.', novos_alimentos: [{ nome: 'Arroz teste', tipo: 'Carboidrato' }], refeicoes: [m('a', 'Prato A'), m('b', 'Prato B')], week: { 1: { almoco: 'a' }, 2: { almoco: 'b' }, 3: { almoco: 'a' }, 4: { almoco: 'b' }, 5: { almoco: 'a' }, 6: { almoco: 'b' } }, resumo: 'Quatro refeições por dia. '.repeat(30) };
    };
  });
  await comecar(page, ['dieta']);
  await page.goto('./#/alimentacao/plano');
  const montar = async () => {
    await page.getByTestId('ai-build').click();
    await page.getByRole('button', { name: '3', exact: true }).click();
    await page.getByTestId('chat-build').click();
  };
  await montar();
  const domingo = page.getByTestId('chat-draft').locator('details').filter({ hasText: 'Domingo' });
  await expect(domingo).toContainText('Igual a sexta');
  await domingo.locator('summary').click();
  await expect(domingo).toContainText('Almoço: Prato A');
  expect(await page.evaluate(() => (window as any).__regra)).toContain('7 dias');
  // O campo encosta no pé da janela: nenhum texto do rascunho aparece por baixo dele.
  await page.waitForTimeout(600);
  await domingo.locator('summary').scrollIntoViewIfNeeded();
  const sobra = await page.evaluate(() => { const c = document.querySelector('.chat-input')!; return c.closest('.sh-body')!.getBoundingClientRect().bottom - c.getBoundingClientRect().bottom; });
  expect(Math.abs(sobra)).toBeLessThan(1.5);
  await shot(page, 'dieta-domingo');
  // Pediu o domingo livre: aí ele fica sem refeições, e os outros dias continuam.
  await page.getByTestId('chat-input').fill('Deixa o domingo livre');
  await page.getByTestId('chat-send').click();
  await expect(domingo).toContainText('Nada planejado');
  await expect(page.getByTestId('chat-draft').locator('details').filter({ hasText: 'Sábado' })).toContainText('Prato B');
  await shot(page, 'dieta-domingo-livre');
  await page.getByRole('button', { name: 'Descartar' }).click();
  await montar();
  await expect(domingo).toContainText('Igual a sexta');
  await page.getByTestId('chat-apply').click();
  await expect(page.locator('.plan-day').filter({ hasText: 'Domingo' })).toContainText('Prato A');
});

test('plano grátis na entrada: 2 áreas mais hábitos, sem Pauta e sem o app prometer montar plano', async ({ page }) => {
  await page.addInitScript(() => { (window as any).__RITUAL_TEST_RECURSOS = { links: false, convites: false, plano: 'gratis', teto: 0 }; });
  await comecar(page, ['dieta', 'leitura', 'habitos'], async () => {
    await expect(page.getByTestId('md-pauta')).toHaveCount(0);
    await page.getByTestId('md-treino').click();
    await expect(page.getByTestId('md-treino')).toHaveAttribute('aria-pressed', 'false');
    await shot(page, 'wz-gratis');
    await ate(page, 'dieta');
    await expect(page.getByTestId('ac-dieta-ia')).toHaveCount(0);
    await expect(page.getByTestId('ac-dieta-livre')).toHaveAttribute('aria-checked', 'true');
  });
  await page.evaluate(() => { window.location.hash = '#/personalizar'; });
  await expect(page.getByTestId('ag-dieta')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('ag-leitura')).toHaveAttribute('aria-pressed', 'true');
});

test('registrar em outro dia: fica no dia aberto, mesmo depois da meia-noite', async ({ page }) => {
  await page.addInitScript(() => { (window as any).__RITUAL_TEST_AI = (task: string) => (task === 'captura' ? { registros: [{ tipo: 'agua', ml: 500, data: null }] } : {}); });
  await comecar(page, ['dieta', 'mente']);
  // Terça, 00:19, com a segunda aberta na tela.
  await page.clock.setFixedTime(new Date('2026-12-22T00:19:00-03:00'));
  await page.reload();
  await expect(page.getByTestId('day-title')).toContainText('22 de dezembro');
  // De madrugada, o cartão do Hoje fecha o dia que acabou.
  await page.getByTestId('ritual-hero-pm').click();
  await expect(page.getByTestId('rt-dia')).toContainText('21/12');
  await page.getByRole('button', { name: 'Fechar' }).click();
  await page.locator('.wd').first().click();
  await expect(page.getByTestId('day-title')).toContainText('21 de dezembro');
  await page.getByTestId('fab').click();
  await expect(page.getByTestId('register-sheet')).toContainText('Em seg, 21/12');
  await expect(page.getByTestId('reg-leve')).toHaveCount(0);
  await shot(page, 'registrar-segunda');
  // A frase sem dia entra na segunda, e a tela não pula para a terça.
  await page.getByTestId('captura-texto').fill('bebi 500 mL de água');
  await page.getByTestId('captura-enviar').click();
  await expect(page.getByTestId('captura-lista')).toContainText('seg, 21/12');
  await page.getByTestId('captura-ok').click();
  await expect(page.getByTestId('day-title')).toContainText('21 de dezembro');
  await expect(page.getByTestId('today-stats')).toContainText('500');
  // O ritual aberto pela folha é o da segunda.
  await page.getByTestId('fab').click();
  await page.getByTestId('reg-ritual-pm').click();
  await expect(page.getByTestId('rt-dia')).toContainText('21/12');
  await page.getByTestId('checkin-geral').locator('[data-testid^="g-mente-"]').nth(3).click();
  await shot(page, 'ritual-segunda');
  await page.getByTestId('rt-checkin-save').click();
  const humores = () => page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const ids: any[] = await new Promise((r) => { const q = db.transaction('records').objectStore('records').getAllKeys(); q.onsuccess = () => r(q.result as any[]); });
    return ids.map(String).filter((k) => k.startsWith('mood:'));
  });
  await expect.poll(humores).toEqual(['mood:2026-12-21:pm']);
});
