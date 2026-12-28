// Site de apresentação (rittuapp.com.br). Montagem: npm run site. Sai em dist-site/, com caminhos relativos: serve em qualquer endereço.
// SITE_NO_AR=1 é a montagem do domínio próprio: libera os buscadores e grava CNAME, robots e sitemap.
import { defineConfig, loadEnv } from 'vite';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AREAS, AVISOS, CLIPES, COMPARA, DUVIDAS, PAGINAS, PALETAS, PLANOS, TONS, anual, reais } from './conteudo.mjs';
const aqui = path.dirname(fileURLToPath(import.meta.url)), noAr = process.env.SITE_NO_AR === '1', DOMINIO = 'rittuapp.com.br';
const li = (x) => x.map((i) => `<li>${i}</li>`).join('');

const partes = {
  avisos: () => AVISOS.map(([a, b, c]) => `<div class="aviso"><i style="background:${c}"></i><p><small>${a}</small>${b}</p></div>`).join(''),
  clipes: () => CLIPES.map(([k, v], i) => `<video${i ? '' : ' class="on"'} data-src="%RAIZ%telas/v-${k}.mp4" poster="%RAIZ%telas/v-${k}-capa.webp" width="590" height="1280" muted loop playsinline preload="none" aria-label="${v}"></video>`).join(''),
  abas: () => AREAS.map((a, i) => `<button role="tab" id="aba-${a.id}" aria-controls="area-${a.id}" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${a.nome}</button>`).join(''),
  areas: () => AREAS.map((a, i) => `<div class="area c-${a.cor}" role="tabpanel" id="area-${a.id}" aria-labelledby="aba-${a.id}"${i ? ' hidden' : ''}><div class="area-t"><h3>${a.titulo}</h3><p class="g">${a.texto}</p><ul>${li(a.itens)}</ul>${a.nota ? `<p class="nota">${a.nota}</p>` : ''}</div><div class="fone"><img src="%RAIZ%telas/${a.id}.webp" width="590" height="1279" alt="${a.alt}" loading="lazy"></div></div>`).join(''),
  tons: () => TONS.map(([n, t], i) => `<button aria-pressed="${!i}" data-fala="${t}">${n}</button>`).join(''),
  cores: () => PALETAS.map(([n, f, t, p], i) => `<button aria-pressed="${!i}" data-cor="${n}" data-f="${f}" data-t="${t}" data-p="${p}"><i style="background:${n === 'vinho' ? '#F2743E' : n === 'escuro' ? '#3D130D' : f}"></i>${n}</button>`).join(''),
  telascores: () => PALETAS.map(([n], i) => `<img${i ? '' : ' class="on"'} data-tela="${n}" src="%RAIZ%telas/cor-${n}.webp" width="590" height="1279" alt="${i ? '' : 'Tela Hoje do Rittu'}" loading="lazy">`).join(''),
  escolha: () => PLANOS.map((p, i) => `<button aria-pressed="${i === 2}" data-plano="${i}">${p.nome}</button>`).join(''),
  planos: () => `<table class="compara" data-plano="2" data-ciclo="mensal"><caption class="so-leitor">Comparação dos cinco planos do Rittu, com preço e o que cada um inclui</caption><thead><tr><td></td>${PLANOS.map((p) => `<th scope="col"><svg viewBox="0 0 100 100" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => { const a = (-90 + i * 360 / 7) * Math.PI / 180; return `<circle cx="${(50 + 37 * Math.cos(a)).toFixed(1)}" cy="${(51 + 37 * Math.sin(a)).toFixed(1)}" r="${i ? 8.5 : 12}"${i < p.dias ? '' : ' class="v"'}/>`; }).join('')}</svg><span class="pl-n" style="font-weight:${p.peso}">${p.nome}</span><span class="pl-f">${p.frase}</span>${p.preco ? `<span class="pr mensal"><b>${reais(p.preco)}</b> por mês<small>Renova todo mês</small></span><span class="pr anual"><b>${reais(anual(p.preco) / 12)}</b> por mês<small>${reais(anual(p.preco))} por ano, de uma vez</small></span>` : '<span class="pr"><b>Grátis</b> <small>Sem prazo para acabar</small></span>'}</th>`).join('')}</tr></thead><tbody>${COMPARA.map(([n, v]) => `<tr><th scope="row">${n}</th>${v.map((x) => `<td>${x === true ? '<svg class="tem" viewBox="0 0 20 20" role="img" aria-label="Inclui"><path d="M4 10.5l4 4 8-9"/></svg>' : x === false ? '<span class="nao" role="img" aria-label="Não inclui"></span>' : x}</td>`).join('')}</tr>`).join('')}</tbody></table>`,
  duvidas: () => DUVIDAS.map(([q, r]) => `<details name="duvidas"><summary>${q}<i class="mais" aria-hidden="true"></i></summary><p>${r.replaceAll('{raiz}', '%RAIZ%')}</p></details>`).join(''),
  chips: () => AREAS.map((a) => `<label class="chip"><input type="checkbox" name="areas" value="${a.id === 'cuidados' ? 'pele' : a.id}"><span>${a.nome}</span></label>`).join('')
};
const marca = readFileSync(path.join(aqui, 'marca.svg'), 'utf8').trim();

const MENU = ['', 'como-funciona', 'areas', 'ia', 'planos', 'duvidas'];
const cabeca = (pg, raiz) => { const [t, d] = PAGINAS[pg], u = `https://${DOMINIO}/${pg && pg + '/'}`; return `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${t}</title><meta name="description" content="${d}"><meta name="theme-color" content="${['convite', 'entrar'].includes(pg) ? '#F2743E' : '#3D130D'}"><link rel="canonical" href="${u}">
<link rel="icon" href="${raiz}icone.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="${raiz}icone-180.png">
<meta property="og:type" content="website"><meta property="og:locale" content="pt_BR"><meta property="og:site_name" content="Rittu"><meta property="og:title" content="${t}"><meta property="og:description" content="${d}"><meta property="og:url" content="${u}"><meta property="og:image" content="https://${DOMINIO}/previa.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<script src="${raiz}js.js" vite-ignore></script><noscript><style>.area[hidden],.passo[hidden]{display:grid!important}.menu-b{display:none}</style></noscript>`; };
const topo = (pg, raiz) => { const a = (p, c = '') => `<a href="${raiz}${p && p + '/'}"${c}${p === pg ? ' aria-current="page"' : ''}>`; return `<a class="pular" href="#conteudo">Ir para o conteúdo</a>
<header class="topo">${a('', ' class="topo-m" aria-label="Rittu, início"').replace(' aria-current="page"', '')}${marca}</a><nav class="topo-n" aria-label="Páginas">${MENU.map((p) => `${a(p)}${PAGINAS[p][2]}</a>`).join('')}</nav>${a('entrar', ' class="bt vazado"')}Entrar</a>${a('convite', ' class="bt cheio"')}<span class="lg">Pedir convite</span><span class="pq">Convite</span></a><button class="menu-b" aria-expanded="false" aria-controls="menu" aria-label="Abrir o menu"><i></i><i></i></button></header>
<div class="menu" id="menu" hidden><nav aria-label="Menu">${[...MENU, 'convite', 'entrar'].map((p) => `${a(p)}${PAGINAS[p][2].toLowerCase()}</a>`).join('')}</nav></div><i id="hoje" aria-hidden="true"></i>`; };
/** Leva à página seguinte do menu, para ninguém precisar voltar ao topo. */
const proxima = (pg, raiz) => { const p = [...MENU, 'convite'][MENU.indexOf(pg) + 1]; return `<a class="segue" href="${raiz}${p}/"><span class="w"><span>${p === 'convite' ? 'Gostou?' : 'A seguir'}</span><b class="tit">${PAGINAS[p][2].toLowerCase()}</b><i class="seta" aria-hidden="true"></i></span></a>`; };
const rodape = (raiz) => `<footer class="fim c-vinho"><div class="w fim-g"><div><div class="fim-m">${marca}<i class="sol pingo-h" data-hoje></i></div><p class="tit">a semana tem sete hojes.</p></div><div class="fim-l"><nav aria-label="Rodapé">${MENU.map((p) => `<a href="${raiz}${p && p + '/'}">${PAGINAS[p][2]}</a>`).join('')}</nav><nav aria-label="Conta e documentos"><a href="${raiz}convite/">Pedir convite</a><a href="${raiz}entrar/">Entrar</a><a href="https://www.instagram.com/rittu.app/" rel="noopener">Instagram</a><a href="${raiz}privacidade.html">Privacidade e contato</a><a href="${raiz}termos.html">Termos de uso</a><a href="${raiz}faq.html">Assinatura e reembolso</a></nav></div><p class="p">As telas são do aplicativo, com uma pessoa fictícia. Notícias e produtos são exemplos.</p><button class="bt vazado" id="parar" aria-pressed="false">Pausar movimento</button></div></footer>`;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.join(aqui, '..'), 'VITE_SUPABASE_');
  const app = process.env.APP_URL || 'https://naththth.github.io/ritual-dia/';
  const banco = process.env.SITE_BANCO || env.VITE_SUPABASE_URL;
  return {
    root: aqui, base: './', publicDir: path.join(aqui, 'public'),
    define: { __APP__: JSON.stringify(app), __BANCO__: JSON.stringify(banco), __CHAVE__: JSON.stringify(env.VITE_SUPABASE_KEY) },
    build: { outDir: path.join(aqui, '../dist-site'), emptyOutDir: true, assetsInlineLimit: 0, rollupOptions: { input: Object.fromEntries([...Object.keys(PAGINAS).map((p) => [p || 'inicio', path.join(aqui, p, 'index.html')]), ['perdida', path.join(aqui, '404.html')]]) } },
    plugins: [{
      name: 'partes',
      transformIndexHtml: { order: 'pre', handler(html, ctx) {
        const pg = ctx.path.replace(/^\/|\/?index\.html$/g, ''), raiz = pg && pg in PAGINAS ? '../' : './';
        return html.replace('<!--cabeca-->', () => cabeca(pg, raiz)).replace('<!--topo-->', () => topo(pg, raiz)).replace('<!--proxima-->', () => proxima(pg, raiz)).replace('<!--rodape-->', () => rodape(raiz))
          .replace(/<!--p:(\w+)-->/g, (_, n) => partes[n]()).replaceAll('<!--marca-->', marca).replaceAll('%RAIZ%', raiz).replaceAll('%APP%', app)
          .replace('<!--robos-->', noAr && !ctx.path.includes('404') ? '' : '<meta name="robots" content="noindex">')
          .replace('<!--trava-->', ctx.server ? '' : `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ${banco}; object-src 'none'; base-uri 'self'; form-action 'self'">`);
      } }
    }, {
      name: 'arquivos-do-site',
      closeBundle() {
        const fora = path.join(aqui, '../dist-site');
        // Política, termos e perguntas da assinatura são os mesmos do app: uma fonte só.
        for (const f of ['privacidade.html', 'termos.html', 'faq.html']) cpSync(path.join(aqui, '../public', f), path.join(fora, f));
        writeFileSync(path.join(fora, '.nojekyll'), '');
        if (!noAr) return;
        // No domínio, a página de erro abre em qualquer endereço: os caminhos dela partem da raiz.
        const e = path.join(fora, '404.html'); writeFileSync(e, readFileSync(e, 'utf8').replaceAll('"./', '"/'));
        writeFileSync(path.join(fora, 'CNAME'), DOMINIO + '\n');
        writeFileSync(path.join(fora, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: https://${DOMINIO}/sitemap.xml\n`);
        writeFileSync(path.join(fora, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${Object.keys(PAGINAS).map((p) => `<url><loc>https://${DOMINIO}/${p && p + '/'}</loc></url>`).join('')}</urlset>\n`);
      }
    }]
  };
});
