import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';
import { medirEncaixe } from './fixtures/encaixe';
import { dadosDeExemplo } from '../../src/domain/relatorio';

// Todas as telas em tamanhos reais de aparelho: nada sai da tela, nada é cortado.
const ROTAS = ['#/', '#/treino', '#/treino/plano', '#/treino/sessoes', '#/treino/registrar', '#/cuidados', '#/cuidados/rotina', '#/cuidados/produtos', '#/pele?p=am', '#/alimentacao', '#/alimentacao/plano', '#/alimentacao/alimentos', '#/alimentacao/refeicoes', '#/alimentacao/refeicao?m=almoco',
  '#/mente', '#/mente/checkin', '#/mente/tomo', '#/mente/ajustes', '#/ritual/pm', '#/ritual/am', '#/indicadores', '#/evolucao', '#/peso', '#/ciclo', '#/habitos', '#/rastreadores', '#/listas', '#/diario', '#/notas', '#/leitura', '#/calendario', '#/semana',
  '#/carreira', '#/carreira/marca', '#/carreira/crescer', '#/pauta', '#/perfil', '#/ajustes', '#/personalizar', '#/ia', '#/planos', '#/integracoes', '#/configurar', '#/minha-constancia', '#/loja', '#/informacoes', '#/mais', '#/resumo/treino', '#/compras', '#/resumo/dieta', '#/plano/training', '#/seu-mes'];

async function semear(page: Page, tema: string) {
  await page.clock.setFixedTime(new Date('2026-12-21T20:10:00-03:00'));
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.waitForTimeout(500);
  await page.evaluate(async (theme) => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const tx = db.transaction('records', 'readwrite'), st = tx.objectStore('records');
    const g = st.get('settings'); await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true, tratamento: 'f', reviewDone: true, callMe: 'Alex', theme, targets: { kcal: 2000, protein: 120 }, waterGoalMl: 2500 });
    const p = (o: any) => st.put({ createdAt: 5, updatedAt: 5, dirty: 0, deleted: 0, date: '2026-12-21', ...o });
    p({ id: 'water:1', kind: 'water', ml: 900 }); p({ id: 'mood:2026-12-21:am', kind: 'mood', period: 'am', mood: 1, energy: 3 });
    p({ id: 'wtemplate:t1', kind: 'wtemplate', name: 'Força A', modalityId: 'mod:musculacao', duration: 45, intensity: 'moderada' });
    p({ id: 'plan:t', kind: 'plan', domain: 'training', validFrom: '2026-12-01', training: { 1: ['wtemplate:t1'], 3: ['wtemplate:t1'] } });
    p({ id: 'workout:1', kind: 'workout', date: '2026-12-20', modalityId: 'mod:corrida', duration: 40, distanceKm: 6, rpe: 6, intensity: 'moderada' });
    p({ id: 'iafato:1', kind: 'iafato', area: 'treino', texto: 'Costuma treinar melhor pela manhã', origem: 'percebeu', base: '9 de 12 treinos em 28 dias' });
    p({ id: 'post:1', kind: 'post', title: 'Post de teste', status: 'agendado', date: '2026-12-20' });
    for (let d = 1; d <= 20; d++) p({ id: `wellness:2026-12-${String(d).padStart(2, '0')}`, kind: 'wellness', date: `2026-12-${String(d).padStart(2, '0')}`, sleepH: 6 + (d % 3) * 0.5, hrv: 40 + d, restingHR: 60, steps: 5000 + d * 100, weight: 70 - d * 0.05 });
    await new Promise((r) => { tx.oncomplete = r; });
  }, tema);
}

const TAMANHOS: [string, number, number][] = [['celular pequeno', 320, 568], ['android comum', 360, 740], ['iphone', 390, 844], ['celular grande', 430, 932], ['tablet pequeno', 600, 960], ['tablet', 768, 1024], ['celular deitado', 844, 390]];

for (const [aparelho, w, h] of TAMANHOS) {
  test(`cabe em ${aparelho} (${w} x ${h})`, async ({ page }) => {
    test.setTimeout(240000);
    await page.setViewportSize({ width: w, height: h });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript((d) => { (window as any).__RITUAL_TEST_RELATORIO = d; }, dadosDeExemplo('Alex'));
    await page.goto('./');
    const achados = (await medirEncaixe(page)).map((a) => `entrada | ${a}`);
    await semear(page, 'claro');
    for (const r of ROTAS) {
      await page.goto('./' + r); await page.reload(); await page.waitForTimeout(400);
      achados.push(...(await medirEncaixe(page)).map((a) => `${r} | ${a}`));
      if (process.env.SHOTS) await page.screenshot({ path: `/home/claude/shots/r-${w}-${r.replace(/[^a-z]+/gi, '_')}.png`, fullPage: true });
    }
    { const fs = await import('node:fs'); fs.writeFileSync(`/tmp/r-${w}.txt`, achados.join('\n')); }
    expect(achados, achados.slice(0, 40).join('\n')).toEqual([]);
  });
}
