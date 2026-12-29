// Pessoa fictícia com um pouco de tudo, no plano pedido.
import type { Page } from '@playwright/test';
import path from 'node:path';

export async function semear(page: Page, recursos: Record<string, unknown>) {
  await page.addInitScript((r) => {
    (window as any).__RITUAL_TEST_RECURSOS = { links: false, convites: false, teto: 0, ...r };
    (window as any).__pedidos = [];
    (window as any).__RITUAL_TEST_AI = (t: string) => { (window as any).__pedidos.push(t); return {}; };
  }, recursos);
  await page.clock.setFixedTime(new Date('2026-12-21T20:10:00-03:00'));
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.waitForTimeout(500);
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const tx = db.transaction('records', 'readwrite'), st = tx.objectStore('records');
    const g = st.get('settings'); await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true, tratamento: 'f', reviewDone: true, callMe: 'Alex', targets: { kcal: 2000, protein: 120 }, waterGoalMl: 2500 });
    const p = (o: any) => st.put({ createdAt: 5, updatedAt: 5, dirty: 0, deleted: 0, date: '2026-12-21', ...o });
    p({ id: 'water:1', kind: 'water', ml: 900 });
    p({ id: 'wtemplate:t1', kind: 'wtemplate', name: 'Força A', modalityId: 'mod:musculacao', duration: 45, intensity: 'moderada' });
    p({ id: 'plan:t', kind: 'plan', domain: 'training', validFrom: '2026-12-01', training: { 1: ['wtemplate:t1'], 3: ['wtemplate:t1'] } });
    p({ id: 'workout:1', kind: 'workout', date: '2026-12-20', modalityId: 'mod:corrida', duration: 40, distanceKm: 6, rpe: 6, intensity: 'moderada' });
    p({ id: 'post:1', kind: 'post', title: 'Post de teste', status: 'agendado', date: '2026-12-20' });
    for (let d = 1; d <= 20; d++) p({ id: `wellness:2026-12-${String(d).padStart(2, '0')}`, kind: 'wellness', date: `2026-12-${String(d).padStart(2, '0')}`, sleepH: 6 + (d % 3) * 0.5, hrv: 40 + d, restingHR: 60, steps: 5000 + d * 100, weight: 70 - d * 0.05 });
    await new Promise((r) => { tx.oncomplete = r; });
  });
}
