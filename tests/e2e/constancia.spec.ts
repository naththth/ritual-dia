import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';

test.use({ timezoneId: 'America/Sao_Paulo' });

// Ciclo de constância fictício: força e LPO fixas, pedal leve opcional na quarta, corrida no domingo e competição de LPO num domingo.
const MACRO = {
  id: 'macro:atual', kind: 'macro', createdAt: 1, updatedAt: 1, deleted: 0, active: true, title: 'Ciclo de constância de teste',
  focus: 'constancia', weeks: 20, start: '2026-12-14',
  events: [{ date: '2027-01-17', sport: 'lpo', label: 'competição de LPO em Caiobá', distanceKm: 0 }],
  frame: {
    1: [{ key: 'strength', templateId: 'wtemplate:fpl1' }],
    2: [{ key: 'lpo', templateId: 'wtemplate:flpo' }],
    3: [{ key: 'bike', minutes: 40, optional: true }],
    4: [{ key: 'lpo', templateId: 'wtemplate:flpo' }],
    6: [{ key: 'strength', templateId: 'wtemplate:fpl6' }],
    7: [{ key: 'run_main', minutes: 45 }]
  },
  runLong: [35, 85], bikeLong: [45, 120]
};
const TEMPLATES = [
  { id: 'wtemplate:fpl1', name: 'Powerlifting segunda teste', modalityId: 'mod:musculacao', duration: 50, intensity: 'moderada', exercises: [{ id: 'exa', group: 'Peito', name: 'Supino competitivo', sets: 3, reps: 5, loadKg: 25, coach: true }] },
  { id: 'wtemplate:fpl6', name: 'Powerlifting sábado teste', modalityId: 'mod:musculacao', duration: 70, intensity: 'intensa' },
  { id: 'wtemplate:flpo', name: 'Aula de LPO teste', modalityId: 'mod:lpo', duration: 60, intensity: 'intensa', time: '19:30' }
].map((t) => ({ ...t, kind: 'wtemplate', createdAt: 1, updatedAt: 1, deleted: 0 }));

async function seed(page: Page, now: string) {
  await page.clock.setFixedTime(new Date(now));
  await page.addInitScript(() => {
    (window as any).__RITUAL_TEST_AI = (task: string, ctx: any) => {
      if (task !== 'training_week') return {};
      (window as any).__weekCtx = ctx;
      const sessoes: any[] = [];
      for (const d of ctx.esqueleto) for (const s of d.sessoes) {
        if (s.sessao_fixa) continue;
        if (s.chave.startsWith('bike')) sessoes.push({ dia: d.dia, chave: s.chave, nome: 'MyWhoosh · Z2 leve', minutos: s.minutos_alvo, intensidade: 'leve', roteiro: 'Z1 a Z2.', blocos: [{ rotulo: 'Aquecimento', minutos: 10, pct: 55 }, { rotulo: 'Z2', minutos: s.minutos_alvo - 15, pct: 62 }, { rotulo: 'Volta à calma', minutos: 5, pct: 50 }] });
        else if (s.chave.startsWith('run')) sessoes.push({ dia: d.dia, chave: s.chave, nome: 'Corrida · contínua em Z2 alto', minutos: s.minutos_alvo, intensidade: 'moderada', roteiro: 'Esforço 5 a 6.', blocos: [{ rotulo: 'Contínuo', minutos: s.minutos_alvo, pct: 70, alvo: 'FC 140 a 155 · esforço 5' }] });
      }
      return { mensagem: `Semana ${ctx.semana.numero}: constância.`, sessoes, _provedor: 'teste' };
    };
  });
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.evaluate(async ({ macro, tmpls }) => {
    const req = indexedDB.open('ritual');
    const db: IDBDatabase = await new Promise((r) => { req.onsuccess = () => r(req.result); });
    const tx = db.transaction('records', 'readwrite');
    const st = tx.objectStore('records');
    const g = st.get('settings');
    await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true, ftp: 190 });
    st.put(macro);
    for (const t of tmpls) st.put(t);
    await new Promise((r) => { tx.oncomplete = r; });
  }, { macro: MACRO, tmpls: TEMPLATES });
  await page.goto('./#/');
  await page.reload();
}

test('ciclo de constância: sem teste nem ioga, prova de LPO na contagem e constância da semana', async ({ page }) => {
  // Domingo 13/12, 18h: a semana 1 (14 a 20/12) está pronta para aprovar.
  await seed(page, '2026-12-13T18:00:00-03:00');
  await page.goto('./#/treino');
  const card = page.getByTestId('week-plan');
  await expect(card).toContainText('Semana 1 de 20 · Constância');
  await expect(card).toContainText(/35\s*dias para competição de LPO em Caiobá/);
  await expect(card).toContainText('Powerlifting segunda teste');
  await expect(card).toContainText('Powerlifting sábado teste');
  await expect(card).toContainText('MyWhoosh · Z2 leve');
  await expect(card).toContainText('Corrida · contínua em Z2 alto');
  await expect(card).not.toContainText('Ioga');
  await expect(card).not.toContainText('ioga fica no app');
  await expect(card.getByTestId('wp-session').filter({ hasText: 'MyWhoosh' })).toContainText('opcional');
  const ctx = await page.evaluate(() => (window as any).__weekCtx);
  expect(ctx.semana).toMatchObject({ numero: 1, de: 20, fase: 'Constância' });
  expect(ctx.foco_do_ciclo).toMatch(/quem treina a pessoa/);
  expect(ctx.esqueleto[6].sessoes[0].teste).toBeUndefined();
  expect(ctx.esqueleto[6].sessoes[0].intencao).toMatch(/5 a 6\/10/);
  const noScroll = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(noScroll).toBeLessThanOrEqual(0);
  if (process.env.SHOTS) await card.screenshot({ path: '/tmp/claude-0/shots/constancia.png' });

  await page.getByTestId('week-approve').click();
  await expect(page.getByTestId('week-plan-compact')).toContainText('Semana aprovada');

  // Segunda 14/12: a semana aprovada é a atual e mostra a constância (0 de 5; o pedal de quarta é bônus).
  await page.clock.setFixedTime(new Date('2026-12-14T09:00:00-03:00'));
  await page.reload();
  await page.goto('./#/treino');
  await expect(page.getByTestId('week-consistency')).toContainText('0 de 5 sessões da semana');
  if (process.env.SHOTS) await page.getByTestId('week-plan-compact').screenshot({ path: '/tmp/claude-0/shots/constancia-semana.png' });
});
