import { test, expect } from '@playwright/test';
import { openTrainingItems } from './fixtures/training';
import path from 'node:path';

test.use({ timezoneId: 'America/Sao_Paulo' });

// O Garmin grava LPO como musculação: no horário da aula, vira LPO e junta com o "Feito" manual.
test('musculação no horário do LPO vira LPO e o comentário tem botão de salvar', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-19T21:20:00-03:00'));
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.evaluate(async () => {
    const req = indexedDB.open('ritual');
    const db: IDBDatabase = await new Promise((r) => { req.onsuccess = () => r(req.result); });
    const tx = db.transaction('records', 'readwrite');
    const st = tx.objectStore('records');
    const base = { deleted: 0, dirty: 0, updatedAt: 5, createdAt: 5 };
    st.put({ ...base, id: 'wtemplate:lpo-t', kind: 'wtemplate', name: 'Aula de LPO', modalityId: 'mod:lpo', duration: 60, intensity: 'intensa', time: '19:30' });
    st.put({ ...base, id: 'plan:training-t', kind: 'plan', domain: 'training', validFrom: '2026-10-01', training: { 1: ['wtemplate:lpo-t'] } });
    st.put({ ...base, id: 'workout:manual-lpo', kind: 'workout', date: '2026-10-19', modalityId: 'mod:lpo', duration: 60, intensity: 'intensa', templateId: 'wtemplate:lpo-t', fromPlan: true });
    st.put({ ...base, id: 'workout:icu:i1', kind: 'workout', date: '2026-10-19', modalityId: 'mod:musculacao', duration: 63, startTime: '2026-10-19T22:37:00Z', feeling: 'técnica boa', metrics: { source: 'intervals', tss: 19, avgHr: 107, maxHr: 156, kcal: 245 } });
    const g = st.get('settings');
    await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true });
    await new Promise((r) => { tx.oncomplete = r; });
  });
  await page.goto('./#/');
  await page.reload();
  await expect(page.getByTestId('day-screen')).toBeVisible();
  await page.goto('./#/treino');
  await expect(page.getByTestId('workout-card')).toHaveCount(1, { timeout: 10000 });
  await expect(page.getByTestId('workout-card')).toContainText('LPO');
  await openTrainingItems(page);
  await expect(page.getByTestId('workout-card')).toContainText('156');
  await expect(page.getByTestId('reclassified')).toBeVisible();
  // "Como foi" mostra o que ela escreveu; em Editar, o texto grava sozinho e aparece "Salvo"
  await expect(page.getByTestId('feel-card')).toContainText('técnica boa');
  await page.getByTestId('feel-edit').click();
  await expect(page.getByTestId('feedback-saved')).toBeVisible();
  await page.getByLabel('Como foi o treino').fill('técnica boa, arranco pesado');
  // grava sozinho, sem botão: o "Salvo" aparece depois que ela para de digitar
  await expect(page.getByTestId('feedback-saved')).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: '/tmp/claude-0/shots/lpo.png', fullPage: true });

  // O que comeu no treino e o carboidrato ficam gravados no treino
  await page.getByTestId('fuel-what').fill('banana');
  await page.getByTestId('fuel-carbs').fill('27g');
  await expect(page.getByTestId('fuel-carbs')).toHaveValue('27');
  await page.getByTestId('feel-done').click();
  await expect(page.getByTestId('feel-card')).toContainText('No treino: banana, 27 g de carboidrato');
  await page.getByTestId('feel-edit').click();

  // LPO tem barra e carga: o lançamento já abre com o que ela escreveu no comentário
  const card = page.getByTestId('workout-card');
  await page.getByLabel('Como foi o treino').fill('Top demais, fiz arremesso com 41kgs e puxada com 51kgs ao final');
  await expect(page.getByTestId('feedback-saved')).toBeVisible();
  await card.getByTestId('exercise-log-open').click();
  await expect(card.getByTestId('exercise-row')).toHaveCount(2);
  await expect(card.getByTestId('exercise-select').first()).toHaveValue('Arremesso');
  await expect(card.getByTestId('exercise-select').nth(1)).toHaveValue('Puxada de arremesso');
  await expect(card.getByTestId('ex-load').first()).toHaveValue('41');
  await expect(card.getByTestId('exercise-add').locator('option').nth(1)).toHaveText('LPO');
  if (process.env.SHOTS) await page.screenshot({ path: '/tmp/claude-0/shots/lpo-log.png', fullPage: true });
  await card.getByTestId('exercise-log-save').click();
  await expect(card.getByTestId('exercise-summary')).toContainText('Arremesso');
  await expect(card.getByTestId('exercise-summary')).toContainText('5×2');
  await expect(card.getByTestId('exercise-summary')).toContainText('51 kg');
  await expect(card.getByTestId('exercise-summary')).not.toContainText('Plano:');
});
