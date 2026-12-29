import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';

test.use({ timezoneId: 'America/Sao_Paulo' });

const preparar = async (page: Page) => {
  await page.clock.setFixedTime(new Date('2026-10-24T12:30:00-03:00'));
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.evaluate(async () => {
    const req = indexedDB.open('ritual');
    const db: IDBDatabase = await new Promise((r) => { req.onsuccess = () => r(req.result); });
    const tx = db.transaction('records', 'readwrite'); const st = tx.objectStore('records'); const g = st.get('settings');
    await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true });
    await new Promise((r) => { tx.oncomplete = r; });
  });
  await page.goto('./#/'); await page.reload();
};
/** Um print comprido, como a rolagem inteira de um app de treino. */
const print = async (page: Page) => Buffer.from((await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 540; c.height = 3600; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 540, 3600); return c.toDataURL('image/png').split(',')[1]; })), 'base64');

// O treinador mandou um treino novo e ela só tem o print: envia, confere, escolhe o dia e aprova.
test('print do treinador vira treino de força no app', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).__RITUAL_TEST_AI = (task: string, ctx: any, images: any[]) => {
      if (task !== 'training_coach') return {};
      (window as any).__ctx = ctx; (window as any).__imgs = images?.length;
      return { mensagem: 'Passei o treino do seu treinador. Confira e escolha o dia.', acoes: [{ tipo: 'propor_treino', data: null, nome: 'Treino do treinador', modalidade_id: 'mod:musculacao', intensidade: 'moderada', do_treinador: true, repete: 'dia', nota: 'Suba as cargas aos poucos.', exercicios: [
        { nome: 'Levantamento romeno com halteres', grupo: 'Pernas', series: 3, reps: 8, carga_kg: 10, como_fazer: 'RPE 7, descanso de 120 s. Descida lenta, subida normal.' },
        { nome: 'Face pull', grupo: 'Ombros', series: 3, reps: 12, carga_kg: 0, como_fazer: 'RPE 6, descanso de 60 s.' }] }] };
    };
  });
  await preparar(page);
  const buffer = await print(page);
  await page.goto('./#/treino');
  await page.getByTestId('coach-open').click();
  await expect(page.getByTestId('coach-send')).toBeDisabled();
  await page.getByTestId('coach-photo-input').setInputFiles({ name: 'treino.png', mimeType: 'image/png', buffer });
  await expect(page.getByTestId('spec-pics').locator('img')).toHaveCount(1);
  await page.getByTestId('coach-send').click();
  const card = page.getByTestId('coach-proposal');
  await expect(card).toContainText('Levantamento romeno com halteres');
  await expect(card).toContainText('3×8, 10 kg');
  await expect(card).not.toContainText('0 kg.');
  expect(await page.evaluate(() => (window as any).__imgs)).toBeGreaterThan(2);
  expect(await page.evaluate(() => (window as any).__ctx.fotos_nesta_mensagem)).toBeGreaterThan(2);
  await page.getByTestId('cp-dia-2026-10-26').click();
  await expect(page.getByTestId('cp-semana')).toHaveText('Toda segunda');
  if (process.env.SHOTS) await page.screenshot({ path: '/tmp/shots/print-card.png' });
  await page.getByTestId('cp-semana').click();
  await page.getByTestId('coach-approve').click();
  await expect(page.getByTestId('coach-done')).toContainText('Treino do treinador vale toda segunda, a partir de 26/10');
  await expect(card).toContainText('Vale toda segunda');
  if (process.env.SHOTS) await page.screenshot({ path: '/tmp/shots/print-ok.png' });
  await page.clock.setFixedTime(new Date('2026-10-26T12:30:00-03:00'));
  await page.reload();
  await page.goto('./#/treino');
  await page.getByText('Treino do treinador').first().click();
  await expect(page.getByTestId('ex-how').first()).toContainText('Descida lenta');
  if (process.env.SHOTS) { await page.getByTestId('ex-how').first().scrollIntoViewIfNeeded(); await page.screenshot({ path: '/tmp/shots/print-treino.png' }); }
});

test('a IA pessoal recebe foto e leva o print à treinadora', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).__RITUAL_TEST_AI = (task: string, _ctx: any, images: any[]) => { if (task !== 'ia_pessoal') return {}; (window as any).__imgs = images?.length; return { mensagem: 'É um treino novo.', encaminhar: { para: 'training', pedido: 'Passa este treino para o app' } }; };
  });
  await preparar(page);
  const buffer = await print(page);
  await page.getByTestId('ia-hoje').click();
  await page.getByTestId('spec-photo-input-pessoal').setInputFiles({ name: 'treino.png', mimeType: 'image/png', buffer });
  await page.getByTestId('spec-send').click();
  await page.getByTestId('ia-encaminhar').click();
  await expect(page.getByTestId('coach-input')).toHaveValue('Passa este treino para o app');
  await expect(page.getByTestId('coach').getByTestId('spec-pics').locator('img')).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).__imgs)).toBeGreaterThan(2);
});
