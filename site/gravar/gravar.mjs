// Grava as telas do site a partir do app de verdade (build em vite preview, porta 4174). Uso: node site/gravar/gravar.mjs [nome...]
import { chromium } from '@playwright/test'; import { execFileSync as run } from 'node:child_process'; import fs from 'node:fs';
import { semear, HOJE } from './semear.mjs';
const FORA = 'site/public/telas'; fs.mkdirSync(FORA, { recursive: true });
const quero = process.argv.slice(2), sim = (n) => !quero.length || quero.includes(n);
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const abrir = async (op, dpr = 2) => { const c = await b.newContext({ baseURL: 'http://localhost:4174/ritual-dia/', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', viewport: { width: 393, height: 852 }, deviceScaleFactor: dpr, hasTouch: true, isMobile: true, serviceWorkers: 'block' }); const p = await c.newPage(); await semear(p, op); return p; };
const ir = async (p, r) => { await p.goto('./' + r); await p.reload(); await p.waitForTimeout(1100); };

const FOTOS = { hoje: ['#/'], treino: ['#/treino'], dieta: ['#/alimentacao'], cuidados: ['#/pele?p=pm'], mente: ['#/mente'], habitos: ['#/rastreadores'], tarefas: ['#/listas'], pauta: ['#/pauta'], carreira: ['#/carreira/crescer'], leitura: ['#/leitura'], ciclo: ['#/ciclo'] };
const webp = (de, para) => run('ffmpeg', ['-v', 'error', '-y', '-i', de, '-vf', 'scale=590:-2', '-c:v', 'libwebp', '-quality', '82', para]);
if (sim('fotos')) { const p = await abrir({}); for (const [n, [r]] of Object.entries(FOTOS)) { await ir(p, r); await p.screenshot({ path: '/tmp/f.png' }); webp('/tmp/f.png', `${FORA}/${n}.webp`); } await p.context().close(); }
if (sim('cores')) for (const [n, paleta, tema] of [['vinho', 'terra', 'claro'], ['mar', 'mar', 'claro'], ['mata', 'mata', 'claro'], ['ameixa', 'ameixa', 'claro'], ['grafite', 'grafite', 'claro'], ['escuro', 'terra', 'escuro']]) { const p = await abrir({ paleta, tema }); await p.screenshot({ path: '/tmp/f.png' }); webp('/tmp/f.png', `${FORA}/cor-${n}.webp`); await p.context().close(); }

// Clipes: o ponto laranja marca o toque.
const toque = async (p, loc) => {
  const el = typeof loc === 'string' ? p.getByTestId(loc).first() : loc; const q = await el.boundingBox(); if (!q) throw new Error('sem alvo');
  await p.evaluate(([x, y]) => { let d = document.getElementById('dedo'); if (!d) { d = document.createElement('i'); d.id = 'dedo'; d.style.cssText = 'position:fixed;z-index:99999;width:44px;height:44px;margin:-22px;border-radius:50%;background:#F2743Ecc;box-shadow:0 0 0 2px #fff9;pointer-events:none;transition:left .45s cubic-bezier(.3,.7,.2,1),top .45s cubic-bezier(.3,.7,.2,1),transform .18s,opacity .25s;left:330px;top:700px;opacity:0'; document.body.append(d); d.offsetWidth; } d.style.opacity = 1; d.style.left = x + 'px'; d.style.top = y + 'px'; }, [q.x + q.width / 2, q.y + q.height / 2]);
  await p.waitForTimeout(520); await p.evaluate(() => { document.getElementById('dedo').style.transform = 'scale(.7)'; }); await p.waitForTimeout(130);
  await el.click({ force: true }); await p.evaluate(() => { const d = document.getElementById('dedo'); d.style.transform = ''; setTimeout(() => { d.style.opacity = 0; }, 260); });
};
const rolar = (p, y, ms = 1100) => p.evaluate(([y, ms]) => new Promise((ok) => { const a = scrollY, t0 = performance.now(); const f = () => { const t = Math.min(1, (performance.now() - t0) / ms), e = t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2; scrollTo(0, a + (y - a) * e); t < 1 ? requestAnimationFrame(f) : ok(); }; f(); }), [y, ms]);
async function clipe(nome, op, rota, roteiro) {
  if (!sim(nome)) return;
  const p = await abrir(op, 1.5); await ir(p, rota);
  const cdp = await p.context().newCDPSession(p), q = []; const dir = `/tmp/q-${nome}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  cdp.on('Page.screencastFrame', (e) => { const f = `${dir}/${String(q.length).padStart(4, '0')}.jpg`; fs.writeFileSync(f, Buffer.from(e.data, 'base64')); q.push([f, e.metadata.timestamp]); void cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, everyNthFrame: 1 });
  await p.waitForTimeout(700); await roteiro(p); await p.waitForTimeout(900); await cdp.send('Page.stopScreencast');
  const fim = Date.now() / 1000; let l = ''; q.forEach(([f, t], i) => { l += `file '${f}'\nduration ${Math.max(.01, (q[i + 1]?.[1] ?? Math.max(t + .8, Math.min(fim, t + 1.2))) - t).toFixed(4)}\n`; }); l += `file '${q.at(-1)[0]}'\n`; fs.writeFileSync(`${dir}/l.txt`, l);
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${dir}/l.txt`, '-vf', 'fps=30,scale=590:-2:flags=lanczos,format=yuv420p', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-movflags', '+faststart', `${FORA}/${nome}.mp4`]);
  run('ffmpeg', ['-v', 'error', '-y', '-i', `${FORA}/${nome}.mp4`, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '80', `${FORA}/${nome}-capa.webp`]);
  console.log(nome, q.length, 'quadros', fs.statSync(`${FORA}/${nome}.mp4`).size); await p.context().close();
}
const cedo = (regs) => regs.filter((r) => !(r.date === HOJE && ['meal', 'mood', 'water', 'intakelog'].includes(r.kind)));
await clipe('v-hoje', { hora: '12:40', antes: (r) => r.filter((x) => x.id !== `meal:${HOJE}:almoco`) }, '#/', async (p) => { await rolar(p, 330); await p.waitForTimeout(400); await toque(p, 'water'); await p.waitForTimeout(700); await toque(p, 'water'); await p.waitForTimeout(900); await rolar(p, 700); await p.waitForTimeout(700); await rolar(p, 0, 1300); });
await clipe('v-manha', { hora: '07:05', antes: cedo }, '#/ritual/am', async (p) => { await toque(p, p.getByRole('button', { name: 'Com energia' })); await p.waitForTimeout(500); await toque(p, 'rt-mood-1'); await p.waitForTimeout(600); await toque(p, p.getByRole('button', { name: /Seguir/ })); await p.waitForTimeout(900); await toque(p, p.getByRole('button', { name: /Remédios|Banho/ }).last()); await p.waitForTimeout(700); await toque(p, p.getByRole('button', { name: /Seguir/ })); await p.waitForTimeout(1500); });
await clipe('v-almoco', { hora: '12:40' }, '#/alimentacao', async (p) => { await p.waitForTimeout(500); await toque(p, p.getByRole('button', { name: /\+?300/ }).first()); await p.waitForTimeout(900); await toque(p, p.getByRole('button', { name: /\+?500/ }).first()); await p.waitForTimeout(800); await rolar(p, 420, 1300); await p.waitForTimeout(900); });
await clipe('v-treino', { hora: '18:20' }, '#/treino', async (p) => { await toque(p, 'titem-head'); await p.waitForTimeout(900); const c = p.getByTestId('set-check'); await c.first().scrollIntoViewIfNeeded(); const y = await p.evaluate(() => scrollY); await p.evaluate(() => scrollTo(0, 0)); await rolar(p, y + 260, 1300); for (let i = 0; i < 4; i++) { await toque(p, c.nth(i)); await p.waitForTimeout(260); } await p.waitForTimeout(700); });
await clipe('v-noite', { hora: '22:10' }, '#/ritual/pm', async (p) => { await toque(p, 'rt-mood-1'); await p.waitForTimeout(500); await toque(p, p.getByRole('button', { name: 'Dia bom' })); await p.waitForTimeout(600); await toque(p, p.getByRole('button', { name: /Seguir/ })); await p.waitForTimeout(1600); });
await clipe('v-semana', { hora: '19:10' }, '#/semana', async (p) => { await rolar(p, 330, 1500); await p.waitForTimeout(1300); await rolar(p, 900, 2200); await p.waitForTimeout(1500); await rolar(p, 330, 1500); });
await b.close();
