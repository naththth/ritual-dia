// Site de apresentação (rittuapp.com.br). Montagem: npm run site. Sai em dist-site/, com caminhos relativos: serve em qualquer endereço.
// SITE_NO_AR=1 é a montagem do domínio próprio: libera os buscadores e grava CNAME, robots e sitemap.
import { defineConfig, loadEnv } from 'vite';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AREAS, AVISOS, CLIPES, COMPARA, DUVIDAS, PAGINAS, PALETAS, PLANOS, TONS, VENDA, anual, comConvite, FIM_DO_ANUAL, promo, reais } from './conteudo.mjs';
const aqui = path.dirname(fileURLToPath(import.meta.url)), noAr = process.env.SITE_NO_AR === '1', DOMINIO = 'rittuapp.com.br';
const li = (x) => x.map((i) => `<li>${i}</li>`).join('');

const partes = {
  avisos: () => AVISOS.map(([a, b, c]) => `<div class="aviso"><i style="background:${c}"></i><p><small>${a}</small>${b}</p></div>`).join(''),
  clipes: () => CLIPES.map(([k, v], i) => `<video${i ? '' : ' class="on"'} data-src="%RAIZ%telas/v-${k}.mp4" poster="%RAIZ%telas/v-${k}-capa.webp" width="590" height="1280" muted loop playsinline preload="none" aria-label="${v}"></video>`).join(''),
  abas: () => AREAS.map((a, i) => `<button role="tab" id="aba-${a.id}" aria-controls="area-${a.id}" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${a.nome}</button>`).join(''),
  areas: () => AREAS.map((a, i) => `<div class="area c-${a.cor}" role="tabpanel" id="area-${a.id}" aria-labelledby="aba-${a.id}"${i ? ' hidden' : ''}><div class="area-t"><h3>${a.titulo}</h3><p class="g">${a.texto}</p><ul>${li(a.itens)}</ul>${a.nota ? `<p class="nota">${a.nota}</p>` : ''}</div><div class="fone"><img src="%RAIZ%telas/${a.id}.webp" width="590" height="1279" alt="${a.alt}" loading="lazy"></div></div>`).join(''),
  tons: () => TONS.map(([n, t], i) => `<button aria-pressed="${!i}" data-fala="${t}">${n}</button>`).join(''),
  cores: () => PALETAS.map(([n, f, t, p], i) => `<button aria-pressed="${!i}" data-cor="${n}" data-f="${f}" data-t="${t}" data-p="${p}"><i style="background:${n === 'vinho' ? '#F2743E' : n === 'escuro' ? '#3D130D' : f}"></i>${n}</button>`).join(''),
  telascores: () => PALETAS.map(([n], i) => `<img${i ? '' : ' class="on"'} data-tela="${n}" src="%RAIZ%telas/cor-${n}.webp" width="590" height="1279" alt="${i ? '' : 'Tela Hoje da Rittu'}" loading="lazy">`).join(''),
  escolha: () => PLANOS.map((p, i) => `<button aria-pressed="${i === 2}" data-plano="${i}">${p.nome}</button>`).join(''),
  planos: () => `<table class="compara" role="table"><caption class="so-leitor">Comparação dos cinco planos da Rittu, com preço e o que cada um inclui</caption><thead role="rowgroup"><tr role="row"><td role="cell"></td>${PLANOS.map((p) => `<th scope="col" role="columnheader"><svg viewBox="0 0 100 100" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => { const a = (-90 + i * 360 / 7) * Math.PI / 180; return `<circle cx="${(50 + 37 * Math.cos(a)).toFixed(1)}" cy="${(51 + 37 * Math.sin(a)).toFixed(1)}" r="${i ? 8.5 : 12}"${i < p.dias ? '' : ' class="v"'}/>`; }).join('')}</svg><span class="pl-n" style="font-weight:${p.peso}">${p.nome}</span><span class="pl-f">${p.frase}</span>${p.preco ? `<a class="pr mensal" href="%RAIZ%assinar/?plano=${p.id}&amp;ciclo=mensal"><b>${reais(p.preco)}</b><span class="per">por mês</span><small>Renova todo mês</small><span class="ir">Quero este<span class="so-leitor">: ${p.nome}, mensal</span></span></a><a class="pr anual" href="%RAIZ%assinar/?plano=${p.id}&amp;ciclo=anual"><s>${promo(`<span class="so-leitor">No mensal, </span>${reais(p.preco)}`)}</s><b>${promo(reais(anual(p.preco) / 12), reais(p.preco))}</b><span class="per">por mês</span><small>${promo(reais(anual(p.preco)), reais(anual(p.preco, false)))} por ano, à vista</small><span class="ir">Quero este<span class="so-leitor">: ${p.nome}, anual</span></span></a>` : '<a class="pr" href="%RAIZ%convite/"><b>Grátis</b><span class="per">sem prazo para acabar</span><span class="ir">Pedir convite</span></a>'}</th>`).join('')}</tr></thead><tbody role="rowgroup">${COMPARA.map(([n, v]) => `<tr role="row"><th scope="row" role="rowheader">${n}</th>${v.map((x) => `<td role="cell">${x === true ? '<svg class="tem" viewBox="0 0 20 20" role="img" aria-label="Inclui"><path d="M4 10.5l4 4 8-9"/></svg>' : x === false ? '<span class="nao" role="img" aria-label="Não inclui"></span>' : x}</td>`).join('')}</tr>`).join('')}</tbody></table>`,
  escolhapago: () => PLANOS.map((p, i) => (p.preco ? `<button aria-pressed="${i === 2}" data-plano="${i}">${p.nome}</button>` : '')).join(''),
  contratos: () => PLANOS.map((p, i) => { if (!p.preco) return ''; const ano = anual(p.preco), ir = (c) => (VENDA ? `<a class="bt escuro" href="%APP%?entrar=google&amp;plano=${p.id}&amp;ciclo=${c}">Continuar com Google</a>` : ''); return `<div class="contrato" data-i="${i}"><h2 class="pl-n" style="font-weight:${p.peso}">${p.nome}</h2><p class="pl-f">${p.frase}</p>
<div class="mensal"><p class="valor"><b>${reais(p.preco)}</b> por mês</p><ul>${li(['Cobrança todo mês, no cartão.', 'Cancele quando quiser: não renova, e você usa até o fim do mês pago.', `Veio por convite? ${reais(comConvite(p.preco))} por mês nos 3 primeiros meses.`])}</ul>${ir('mensal')}</div>
<div class="anual"><p class="valor"><span class="antes">${promo(`12 meses no mensal: <s>${reais(p.preco * 12)}</s>`)}</span><b>${promo(reais(ano), reais(anual(p.preco, false)))}</b> por ano</p><p class="agora">${promo(`Só até o Carnaval, 9 de fevereiro: ${reais(p.preco * 12 - ano)} a menos em 12 meses.`)}</p><ul>${li([`Uma cobrança por ano, no cartão. Dá ${promo(reais(ano / 12), reais(p.preco))} por mês.`, 'Cancele quando quiser: não renova, e você usa até completar o ano pago.', `Veio por convite? ${promo(reais(comConvite(p.preco, true)), reais(comConvite(p.preco, true, false)))} no primeiro ano.`])}</ul>${ir('anual')}</div></div>`; }).join('') + (VENDA ? '<p>Você entra, confirma o plano e paga pela Stripe. Nos primeiros 7 dias, dá para desistir e receber tudo de volta. Se você ainda está nos 14 dias do convite, a assinatura abre quando eles terminarem.</p>' : '<p>As assinaturas abrem em breve. Com o convite, você usa tudo por 14 dias antes de decidir e assina com desconto.</p><a class="bt escuro" href="%RAIZ%convite/">Pedir convite</a>'),
  duvidas: () => DUVIDAS.map(([q, r]) => `<details name="duvidas"><summary>${q}<i class="mais" aria-hidden="true"></i></summary><p>${r.replaceAll('{raiz}', '%RAIZ%')}</p></details>`).join(''),
  chips: () => AREAS.map((a) => `<label class="chip"><input type="checkbox" name="areas" value="${a.id === 'cuidados' ? 'pele' : a.id}"><span>${a.nome}</span></label>`).join('')
};
const marca = readFileSync(path.join(aqui, 'marca.svg'), 'utf8').trim();

const MENU = ['', 'como-funciona', 'areas', 'ia', 'planos', 'duvidas'];
const cabeca = (pg, raiz) => { const [t, d] = PAGINAS[pg], u = `https://${DOMINIO}/${pg && pg + '/'}`; return `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${t}</title><meta name="description" content="${d}"><meta name="theme-color" content="${['convite', 'assinar'].includes(pg) ? '#F2743E' : '#3D130D'}"><link rel="canonical" href="${u}">
<link rel="icon" href="${raiz}icone.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="${raiz}icone-180.png">
<meta property="og:type" content="website"><meta property="og:locale" content="pt_BR"><meta property="og:site_name" content="Rittu"><meta property="og:title" content="${t}"><meta property="og:description" content="${d}"><meta property="og:url" content="${u}"><meta property="og:image" content="https://${DOMINIO}/previa.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<script src="${raiz}js.js" vite-ignore></script><noscript><style>.area[hidden],.passo[hidden]{display:grid!important}.menu-b{display:none}</style></noscript>`; };
const topo = (pg, raiz) => { const a = (p, c = '') => `<a href="${raiz}${p && p + '/'}"${c}${p === pg ? ' aria-current="page"' : ''}>`; return `<a class="pular" href="#conteudo">Ir para o conteúdo</a>
<header class="topo">${a('', ' class="topo-m" aria-label="Rittu, início"').replace(' aria-current="page"', '')}${marca}</a><nav class="topo-n" aria-label="Páginas">${MENU.map((p) => `${a(p)}${PAGINAS[p][2]}</a>`).join('')}</nav>${`<a href="%APP%" class="bt vazado">`}Entrar</a>${a('convite', ' class="bt cheio"')}<span class="lg">Pedir convite</span><span class="pq">Convite</span></a><button class="menu-b" aria-expanded="false" aria-controls="menu" aria-label="Abrir o menu"><i></i><i></i></button></header>
<div class="menu" id="menu" hidden><nav aria-label="Menu">${[...MENU, 'convite'].map((p) => `${a(p)}${PAGINAS[p][2].toLowerCase()}</a>`).join('')}<a href="%APP%">entrar</a></nav></div><i id="hoje" aria-hidden="true"></i>`; };
/** Leva à página seguinte do menu, para ninguém precisar voltar ao topo. */
const proxima = (pg, raiz) => { const p = [...MENU, 'convite'][MENU.indexOf(pg) + 1]; return `<a class="segue" href="${raiz}${p}/"><span class="w"><span>${p === 'convite' ? 'Gostou?' : 'A seguir'}</span><b class="tit">${PAGINAS[p][2].toLowerCase()}</b><i class="seta" aria-hidden="true"></i></span></a>`; };
const rodape = (raiz) => `<footer class="fim c-vinho"><div class="w fim-g"><div><div class="fim-m">${marca}<i class="sol pingo-h" data-hoje></i></div><p class="tit">a semana tem sete hojes.</p></div><div class="fim-l"><nav aria-label="Rodapé">${MENU.map((p) => `<a href="${raiz}${p && p + '/'}">${PAGINAS[p][2]}</a>`).join('')}</nav><nav aria-label="Conta e documentos"><a href="${raiz}convite/">Pedir convite</a><a href="%APP%">Entrar</a><a href="https://www.instagram.com/rittu.app/" rel="noopener">Instagram</a><a href="${raiz}privacidade.html">Privacidade e contato</a><a href="${raiz}termos.html">Termos de uso</a><a href="${raiz}faq.html">Perguntas frequentes</a><a class="mail" href="mailto:contato@rittuapp.com.br">contato@rittuapp.com.br</a></nav></div><p class="p">As telas são do aplicativo, com uma pessoa fictícia. Notícias e produtos são exemplos.</p><button class="bt vazado" id="parar" aria-pressed="false">Pausar movimento</button></div></footer>`;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.join(aqui, '..'), 'VITE_SUPABASE_');
  const app = process.env.APP_URL || 'https://app.rittuapp.com.br/';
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
          .replace(/<!--p:(\w+)-->/g, (_, n) => partes[n]()).replace(/data-promo="(sim|nao)"(?: hidden)?/g, (_, q) => `data-promo="${q}"${(q === 'sim') === Date.now() < FIM_DO_ANUAL ? '' : ' hidden'}`).replaceAll('<!--marca-->', marca).replaceAll('%RAIZ%', raiz).replaceAll('%APP%', app).replaceAll('R$ ', () => 'R$\u00a0').replace(/<!--(\/?)(aberta|fechada)-->/g, (t, f, q) => (f ? '<!--fim-->' : `<!--${(q === 'aberta') === VENDA ? 'fica' : 'sai'}-->`)).replace(/<!--sai-->.*?<!--fim-->/gs, '').replace(/<!--(fica|fim)-->/g, '')
          .replace('<!--robos-->', noAr && !ctx.path.includes('404') ? '' : '<meta name="robots" content="noindex">')
          .replace('<!--trava-->', ctx.server ? '' : `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ${banco}; object-src 'none'; base-uri 'self'; form-action 'self'">`);
      } }
    }, {
      name: 'arquivos-do-site',
      closeBundle() {
        const fora = path.join(aqui, '../dist-site');
        // Política, termos e perguntas da assinatura são os mesmos do app: uma fonte só.
        for (const f of ['privacidade.html', 'termos.html', 'faq.html', 'paginas.css', 'paginas.js']) cpSync(path.join(aqui, '../public', f), path.join(fora, f));
        cpSync(path.join(aqui, '../public/fontes'), path.join(fora, 'fontes'), { recursive: true });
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
