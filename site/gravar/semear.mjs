// Pessoa fictícia (Alex) para as telas do site. Nada aqui vem de uma conta real; marcas, tarefas e notícias são inventadas.
import path from 'node:path';
export const HOJE = '2027-01-20';
const dia = (n) => { const d = new Date(`${HOJE}T12:00:00-03:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

export function registros() {
  const r = [], p = (o) => r.push({ createdAt: Date.parse(`${o.date ?? '2026-12-01'}T12:00:00-03:00`), updatedAt: 5, dirty: 0, deleted: 0, ...o });
  // Alimentos e refeições
  const F = [['frango', 'Frango grelhado', 'Proteína', 159, 32, 0, 2.5], ['arroz', 'Arroz integral', 'Carboidrato', 124, 2.6, 25.8, 1], ['feijao', 'Feijão carioca', 'Leguminosas', 76, 4.8, 13.6, .5], ['salada', 'Salada de folhas', 'Vegetais', 15, 1.3, 2.4, .2], ['ovo', 'Ovo mexido', 'Proteína', 150, 12, 1.5, 10.5], ['pao', 'Pão integral', 'Carboidrato', 253, 9.4, 49.9, 3.7], ['mamao', 'Mamão', 'Frutas', 40, .5, 10.4, .1], ['iogurte', 'Iogurte natural', 'Laticínios', 51, 4.1, 1.9, 3], ['banana', 'Banana prata', 'Frutas', 98, 1.3, 26, .1], ['aveia', 'Aveia em flocos', 'Carboidrato', 394, 13.9, 66.6, 8.5]];
  for (const [id, name, type, kcal, pr, c, f] of F) p({ id: `food:${id}`, kind: 'food', name, type, portions: [], n: { kcal, p: pr, c, f }, imageTried: true });
  const it = (...x) => x.map(([a, g]) => ({ foodId: `food:${a}`, portion: `${g} g`, grams: g }));
  for (let d = -20; d <= 0; d++) {
    p({ id: `meal:${dia(d)}:cafe`, kind: 'meal', date: dia(d), mealType: 'cafe', items: it(['ovo', 100], ['pao', 50], ['mamao', 150]) });
    p({ id: `meal:${dia(d)}:almoco`, kind: 'meal', date: dia(d), mealType: 'almoco', items: it(['frango', 140], ['arroz', 130], ['feijao', 100], ['salada', 80]) });
    if (d < 0) { p({ id: `meal:${dia(d)}:lanche`, kind: 'meal', date: dia(d), mealType: 'lanche', items: it(['iogurte', 170], ['banana', 90], ['aveia', 30]) }); p({ id: `meal:${dia(d)}:jantar`, kind: 'meal', date: dia(d), mealType: 'jantar', items: it(['frango', 120 + (d % 3) * 10], ['arroz', 100], ['salada', 100]) }); }
    p({ id: `water:${dia(d)}`, kind: 'water', date: dia(d), ml: d ? 2300 + ((d * 7) % 5) * 100 : 1200 });
    const s = 6.4 + (((d + 21) * 5) % 9) * .2;
    p({ id: `wellness:${dia(d)}`, kind: 'wellness', date: dia(d), sleepH: d === 0 ? 7.4 : +s.toFixed(1), hrv: 48 + ((d + 21) * 3) % 14, restingHR: 58 - ((d + 21) % 4), steps: 6200 + (((d + 21) * 7) % 11) * 420, weight: +(71.8 - (d + 21) * .05).toFixed(1) });
    p({ id: `mood:${dia(d)}:am`, kind: 'mood', date: dia(d), period: 'am', mood: [0, 1, 1, 0, -1, 1, 2][(d + 21) % 7], energy: 2 + ((d + 21) % 3), wake: 'ok', sleepQuality: 2, tags: [] });
    if (d < 0) p({ id: `mood:${dia(d)}:pm`, kind: 'mood', date: dia(d), period: 'pm', mood: [1, 1, 0, 0, 0, 2, 1][(d + 21) % 7], energy: 2, tags: [] });
  }
  // Treino
  const ex = (id, group, name, sets, reps, kg) => ({ id, group, name, sets, reps, loadKg: kg });
  const A = [ex('a1', 'Pernas', 'Agachamento livre', 4, 8, 50), ex('a2', 'Pernas', 'Leg press', 3, 10, 120), ex('a3', 'Glúteos', 'Elevação pélvica', 3, 10, 70), ex('a4', 'Core', 'Prancha', 3, 1)];
  const B = [ex('b1', 'Peito', 'Supino reto com barra', 4, 8, 35), ex('b2', 'Costas', 'Remada curvada', 4, 8, 40), ex('b3', 'Ombros', 'Desenvolvimento', 3, 10, 14)];
  p({ id: 'wtemplate:a', kind: 'wtemplate', name: 'Força - pernas', modalityId: 'mod:musculacao', duration: 50, intensity: 'moderada', exercises: A });
  p({ id: 'wtemplate:b', kind: 'wtemplate', name: 'Força - superiores', modalityId: 'mod:musculacao', duration: 45, intensity: 'moderada', exercises: B });
  p({ id: 'wtemplate:c', kind: 'wtemplate', name: 'Corrida leve', modalityId: 'mod:corrida', duration: 35, intensity: 'leve', distanceKm: 5 });
  p({ id: 'wtemplate:y', kind: 'wtemplate', name: 'Yoga', modalityId: 'mod:yoga', duration: 40, intensity: 'leve' });
  p({ id: 'plan:t', kind: 'plan', domain: 'training', validFrom: '2026-12-01', training: { 1: ['wtemplate:b'], 2: ['wtemplate:c'], 3: ['wtemplate:a'], 4: ['wtemplate:y'], 5: ['wtemplate:b'], 6: ['wtemplate:c'] } });
  for (let d = -21; d < 0; d++) {
    const wd = new Date(`${dia(d)}T12:00:00-03:00`).getDay();
    const o = { 1: ['b', 'musculacao', 46, B], 2: ['c', 'corrida', 34], 3: ['a', 'musculacao', 52, A], 5: ['b', 'musculacao', 44, B], 6: ['c', 'corrida', 41] }[wd];
    if (o) p({ id: `workout:${dia(d)}`, kind: 'workout', date: dia(d), modalityId: `mod:${o[1]}`, duration: o[2], intensity: 'moderada', rpe: 6, templateId: `wtemplate:${o[0]}`, fromPlan: true, ...(o[1] === 'corrida' ? { distanceKm: +(o[2] / 6.4).toFixed(1) } : {}), ...(o[3] ? { exercises: o[3].map((e) => ({ ...e, loadKg: e.loadKg && e.loadKg - 2, planned: { name: e.name, sets: e.sets, reps: e.reps, loadKg: e.loadKg && e.loadKg - 2 } })) } : {}) });
  }
  // Cuidados
  const P = [['limpa', 'Gel de limpeza suave', 'limpeza', 'ambos', 'Aplicar no rosto úmido por 30 segundos e enxaguar.'], ['vitc', 'Sérum de vitamina C', 'seruns', 'am', 'Três gotas no rosto seco, antes do hidratante.'], ['hidra', 'Hidratante leve', 'hidratacao', 'ambos', 'Uma camada fina, com a pele ainda úmida.'], ['fps', 'Protetor solar FPS 50', 'fps', 'am', 'Dois dedos para rosto e pescoço.'], ['nia', 'Sérum calmante', 'seruns', 'pm', 'Espalhar com as mãos, sem esfregar.']];
  P.forEach(([id, name, group, period, howShort]) => p({ id: `product:${id}`, kind: 'product', brand: 'Exemplo', name, group, area: 'rosto', period, status: 'em_uso', howShort, imageTried: true }));
  const sp = (base) => ({ base: base.map((x) => `product:${x}`), days: {} });
  p({ id: 'plan:s', kind: 'plan', domain: 'skin', validFrom: '2026-12-01', skin: { am: sp(['limpa', 'vitc', 'hidra', 'fps']), pm: sp(['limpa', 'nia', 'hidra']), recovery: { am: ['product:limpa', 'product:hidra', 'product:fps'], pm: ['product:limpa', 'product:hidra'] } } });
  for (let d = -20; d <= 0; d++) for (const per of ['am', 'pm']) if (d < 0) { const ids = (per === 'am' ? ['limpa', 'vitc', 'hidra', 'fps'] : ['limpa', 'nia', 'hidra']).map((x) => `product:${x}`); p({ id: `skin:${dia(d)}:${per}`, kind: 'skin', date: dia(d), period: per, condition: 'boa', signals: {}, productIds: ids, plannedIds: ids }); }
  // Tarefas, hábitos e rastreadores
  [['Marcar revisão do carro', 'alta', 0], ['Responder o contrato', 'alta', 0], ['Comprar filtro de café', 'baixa', 0], ['Agendar dentista', 'media', 2], ['Separar roupas para doar', 'baixa', 4]].forEach(([title, priority, d], i) => p({ id: `task:${i}`, kind: 'task', title, categoryId: 'cat:pessoal', priority, status: 'pendente', tags: [], subtasks: [], history: [], plannedDate: dia(d) }));
  p({ id: 'task:f', kind: 'task', title: 'Pagar a internet', categoryId: 'cat:pessoal', priority: 'media', status: 'concluida', completedDate: HOJE, plannedDate: HOJE, tags: [], subtasks: [], history: [] });
  [['ler', 'Ler antes de dormir', 'sim'], ['cha', 'Xícaras de chá', 'soma', 'xíc.', 2], ['along', 'Alongar', 'sim']].forEach(([id, nome, tipo, unidade, meta], i) => { p({ id: `tracker:${id}`, kind: 'tracker', nome, tipo, unidade, meta, order: i }); for (let d = -27; d < 0; d++) if ((d * 3 + i) % 5) p({ id: `tlog:tracker:${id}:${dia(d)}`, kind: 'tlog', trackerId: `tracker:${id}`, date: dia(d), valor: tipo === 'sim' ? 1 : 1 + (Math.abs(d * 5) % 4) }); });
  p({ id: 'habit:med', kind: 'habit', title: 'Meditar 5 minutos', freq: 'diaria', target: 1, priority: 'media', order: 1 });
  p({ id: 'habit:ing', kind: 'habit', title: 'Estudar inglês', freq: 'semanal', target: 3, priority: 'media', order: 2 });
  for (let d = -20; d < 0; d++) { if (d % 4) p({ id: `hlog:habit:med:${dia(d)}`, kind: 'hlog', habitId: 'habit:med', date: dia(d), done: true }); if (d % 2) p({ id: `hlog:habit:ing:${dia(d)}`, kind: 'hlog', habitId: 'habit:ing', date: dia(d), done: true }); }
  // Leitura (títulos em domínio público)
  [['dom', 'Dom Casmurro', 'Machado de Assis', 256, 'lendo', 142], ["cortico", "O Cortiço", "Aluísio Azevedo", 304, "quero_ler"], ['bras', 'Memórias Póstumas de Brás Cubas', 'Machado de Assis', 240, 'lido', 240], ['iracema', 'Iracema', 'José de Alencar', 128, 'quero_ler']].forEach(([id, title, a, pages, status, currentPage]) => p({ id: `book:${id}`, kind: 'book', title, authors: [a], pages, status, currentPage, startedAt: '2027-01-04', ...(status === 'lido' ? { finishedAt: '2027-01-10', rating: 5 } : {}), quotes: [] }));
  for (let d = -10; d <= 0; d++) p({ id: `readlog:${d}`, kind: 'readlog', date: dia(d), bookId: 'book:dom', pages: 12 });
  // Ciclo
  for (const s of [-68, -40, -12]) for (let k = 0; k < 5; k++) p({ id: `cycle:${dia(s + k)}`, kind: 'cycle', date: dia(s + k), flow: k < 3 ? 'medio' : 'leve', symptoms: k ? [] : ['Cólica'] });
  // Carreira
  [['Curso de análise de dados', 'curso', 'fazendo'], ['Falar em um evento da área', 'meta', 'quero'], ['Dar feedback melhor', 'competencia', 'fazendo'], ['Apresentar o projeto anual', 'meta', 'feito']].forEach(([title, type, status], i) => p({ id: `devitem:${i}`, kind: 'devitem', title, type, status }));
  // Pauta
  const N = [['mercado', 'Exemplo: feira de bairro volta às quartas', 'Horário estendido e mais barracas de comida pronta.', 'vida'], ['saude', 'Exemplo: dormir em horário regular pesa mais que dormir muito', 'Estudo fictício acompanhou a rotina de sono por um ano.', 'saude'], ['carreira', 'Exemplo: empresas testam semana com menos reuniões', 'Equipes ganharam blocos longos para trabalhar.', 'carreira'], ['dinheiro', 'Exemplo: conta de luz muda de bandeira em fevereiro', 'O que muda no valor e como se preparar.', 'dinheiro'], ['mundo', 'Exemplo: cidades ampliam ciclovias', 'Novos trechos ligam bairros a estações.', 'vida']];
  p({ id: `pauta:${HOJE}`, kind: 'pauta', date: HOJE, status: 'pronta', geradaEm: Date.parse(`${HOJE}T06:30:00-03:00`), lidas: [], itens: N.map(([lente, titulo, resumo, area], i) => ({ id: `n${i}`, lente, titulo, fonte: 'Notícia de exemplo', url: 'https://example.com', minutos: 2, resumo, porque: 'Texto de exemplo para mostrar como a notícia aparece.', impactos: [{ area, nivel: 'medio', texto: 'Como isso toca o seu dia, em uma frase.' }], verificado: true })) });
  p({ id: 'intake:d', kind: 'intake', name: 'Vitamina D', type: 'vitamina', dose: '1 cápsula', times: ['07:00'], active: true, order: 1 });
  for (let d = -20; d <= 0; d++) p({ id: `intakelog:${dia(d)}`, kind: 'intakelog', date: dia(d), itemId: 'intake:d', slot: '07:00', status: 'tomei', takenAt: '07:05' });
  return r;
}

/** Abre o app publicado localmente com a Alex dentro. */
export async function semear(page, { hora = '19:10', paleta = 'terra', tema = 'claro', antes } = {}) {
  await page.addInitScript(() => { window.__RITUAL_TEST_RECURSOS = { links: false, convites: false, plano: 'convite' }; });
  await page.clock.setFixedTime(new Date(`${HOJE}T${hora}:00-03:00`));
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.waitForTimeout(500);
  let regs = registros(); if (antes) regs = antes(regs);
  await page.evaluate(async ({ regs, paleta, tema, dias }) => {
    const db = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const tx = db.transaction(['records', 'meta'], 'readwrite'), st = tx.objectStore('records');
    const todos = st.getAll(); await new Promise((r) => { todos.onsuccess = r; });
    for (const x of todos.result) if (['task', 'habit', 'goal', 'product', 'food'].includes(x.kind)) st.delete(x.id);
    const g = todos.result.find((x) => x.id === 'settings');
    st.put({ ...g, onboarded: true, reviewDone: true, callMe: 'Alex', tratamento: 'n', palette: paleta, theme: tema, waterGoalMl: 2500, targets: { kcal: 2100, p: 125, c: 240, f: 65 }, readingGoal: 12, tasksApp: 'ritual', setup: { at: 1, dispensado: true }, rastreadoresVistos: true, consent: { at: Date.now(), v: '9999-12-31' }, bar: ['treino', 'dieta', 'pele'], place: undefined, ia: { nome: 'Rittu', naoAprende: true }, profile: { ...(g.profile ?? {}), sex: 'F', heightCm: 170, weightKg: 71, goal: 'manter', cycle: { tracks: true, typicalLength: 28, typicalPeriod: 5 } } });
    for (const x of regs) st.put(x);
    // Sequência de 18 dias, na regra do próprio app (60% do dia).
    const d = {}; for (const k of dias) d[k] = { alvo: ['agua', 'refeicoes', 'mente'], feitos: ['agua', 'refeicoes', 'mente'], provas: ['mente'], pago: true };
    tx.objectStore('meta').put({ key: 'jogo:local', value: { inicio: dias[0], fechadoAte: dias.at(-1), visto: dias.at(-1), dias: d, protetores: 0, protegidos: [], compras: [], trofeus: {}, diasLivres: 0, livres: [], vistas: {}, pagas: {} } });
    await new Promise((r) => { tx.oncomplete = r; });
  }, { regs, paleta, tema, dias: Array.from({ length: 18 }, (_, i) => dia(i - 18)) });
  await page.goto('./#/'); await page.reload(); await page.waitForTimeout(900);
}
