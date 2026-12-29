// Desenha as capas dos e-mails (public/email). Rode de novo só se o logo, a paleta ou as telas do site mudarem: node scripts/capas-email.mjs
// São imagens fechadas porque programa de e-mail não mostra SVG nem fonte própria, e o tema escuro dele inverte cor de fundo, mas não imagem.
import { chromium } from '@playwright/test';
import fs from 'node:fs';
const traco = fs.readFileSync('src/ui/Brand.tsx', 'utf8').match(/TRACO_NOME = '([^']+)'/)[1];
const tela = (n) => `data:image/webp;base64,${fs.readFileSync(`site/public/telas/${n}.webp`).toString('base64')}`;
const logo = (cor) => `<svg class="logo" viewBox="0 14 428 156"><path d="${traco}" fill="none" stroke="${cor}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/><circle cx="100" cy="28" r="12" fill="#F2743E"/></svg>`;
const roda = (cor, op) => `<svg class="roda" viewBox="0 0 100 100">${Array.from({ length: 7 }, (_, i) => { const a = (-90 + (i * 360) / 7) * Math.PI / 180; return `<circle cx="${50 + 34 * Math.cos(a)}" cy="${50 + 34 * Math.sin(a)}" r="${i ? 8 : 12}" fill="${i ? cor : '#F2743E'}" opacity="${i ? op : 1}"/>`; }).join('')}</svg>`;
const fones = (l) => `<div class="fones n${l.length}">${l.map((n) => `<div class="fone"><img src="${tela(n)}"></div>`).join('')}</div>`;
const CAPAS = {
  entrada: { h: 640, bg: '#3D130D', html: logo('#F5EFEA') + fones(['treino', 'hoje', 'dieta']) },
  semana: { h: 640, bg: '#D8DCBA', html: logo('#3D130D') + fones(['v-semana-capa', 'dieta']) },
  planos: { h: 400, bg: '#E3A857', html: logo('#3D130D') + roda('#3D130D', 0.9) },
  conta: { h: 320, bg: '#3D130D', html: logo('#F5EFEA') + roda('#F5EFEA', 0.22) }
};
const css = `*{box-sizing:border-box}body{margin:0;position:relative;overflow:hidden;width:1200px}
.logo{position:absolute;left:72px;top:64px;height:84px}
.roda{position:absolute;right:-70px;top:-10%;height:135%}
.fones{position:absolute;left:0;right:0;top:206px;display:flex;justify-content:center;gap:36px}
.fone{width:332px;height:720px;border-radius:44px;overflow:hidden;border:9px solid #1f0906;background:#1f0906}.fone img{width:100%;display:block;border-radius:34px}
.n3 .fone:nth-child(1),.n3 .fone:nth-child(3){margin-top:70px}
.n2{justify-content:flex-end;padding-right:72px;top:64px}.n2 .fone:nth-child(2){margin-top:110px}`;
const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), p = await b.newPage();
fs.mkdirSync('public/email', { recursive: true });
for (const [nome, c] of Object.entries(CAPAS)) {
  await p.setViewportSize({ width: 1200, height: c.h });
  await p.setContent(`<style>${css}body{height:${c.h}px;background:${c.bg}}</style>${c.html}`);
  await p.waitForTimeout(200);
  await p.screenshot({ path: `public/email/${nome}.jpg`, type: 'jpeg', quality: 86 });
}
await p.setViewportSize({ width: 144, height: 144 });
await p.setContent(`<style>body{margin:0;width:144px;height:144px}svg{display:block}</style>${fs.readFileSync('public/icons/mark.svg', 'utf8').replace('<svg ', '<svg width="144" height="144" ')}`);
await p.screenshot({ path: 'public/email/simbolo.png', omitBackground: true });
await b.close();
