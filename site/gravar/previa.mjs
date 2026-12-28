// Imagem que aparece quando o link é compartilhado (1200 x 630). Uso: node site/gravar/previa.mjs, com o site em 4180.
import { chromium } from '@playwright/test';
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined }), p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto('http://localhost:4180/'); await p.evaluate(() => {
  const marca = document.querySelector('.topo-m').innerHTML; document.documentElement.className = 'parado';
  document.body.innerHTML = `<div style="position:fixed;inset:0;background:#3D130D;color:#F5EFEA;overflow:hidden"><h1 class="tit" style="position:absolute;left:58px;top:70px;font-size:212px;font-weight:900;letter-spacing:-.07em;white-space:nowrap;margin:0;line-height:.9">hoje dá<i class="ponto"></i></h1><p style="position:absolute;left:66px;top:352px;font-size:33px;line-height:1.35;width:560px">Treino, comida, cuidados, cabeça e tarefas no mesmo lugar.</p><div style="position:absolute;left:66px;bottom:54px;height:56px">${marca}</div><div class="fone" style="position:absolute;right:70px;top:330px;width:330px"><img src="./telas/hoje.webp"></div></div>`; });
await p.waitForTimeout(700); await p.screenshot({ path: 'site/public/previa.png' }); await b.close();
