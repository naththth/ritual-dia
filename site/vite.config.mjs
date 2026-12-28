// Site de apresentação (rittuapp.com.br). Montagem: npm run site. Sai em dist-site/, com caminhos relativos: serve em qualquer endereço.
// SITE_NO_AR=1 é a montagem do domínio próprio: libera os buscadores e grava CNAME, robots e sitemap.
import { defineConfig, loadEnv } from 'vite';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AREAS, AVISOS, CLIPES, DUVIDAS, PALETAS, PLANOS, TONS } from './conteudo.mjs';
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
  planos: () => PLANOS.map((p) => `<details name="planos"><summary><span class="pl-n" style="font-weight:${p.peso}">${p.nome}</span><span class="pl-f">${p.frase}</span><i class="mais" aria-hidden="true"></i></summary><ul>${li(p.itens)}</ul></details>`).join(''),
  duvidas: () => DUVIDAS.map(([q, r]) => `<details name="duvidas"><summary>${q}<i class="mais" aria-hidden="true"></i></summary><p>${r.replaceAll('{raiz}', '%RAIZ%')}</p></details>`).join(''),
  chips: () => AREAS.map((a) => `<label class="chip"><input type="checkbox" name="areas" value="${a.id === 'cuidados' ? 'pele' : a.id}"><span>${a.nome}</span></label>`).join('')
};
const marca = readFileSync(path.join(aqui, 'marca.svg'), 'utf8').trim();

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.join(aqui, '..'), 'VITE_SUPABASE_');
  const app = process.env.APP_URL || 'https://naththth.github.io/ritual-dia/';
  const banco = process.env.SITE_BANCO || env.VITE_SUPABASE_URL;
  return {
    root: aqui, base: './', publicDir: path.join(aqui, 'public'),
    define: { __APP__: JSON.stringify(app), __BANCO__: JSON.stringify(banco), __CHAVE__: JSON.stringify(env.VITE_SUPABASE_KEY) },
    build: { outDir: path.join(aqui, '../dist-site'), emptyOutDir: true, assetsInlineLimit: 0, rollupOptions: { input: { inicio: path.join(aqui, 'index.html'), entrar: path.join(aqui, 'entrar/index.html'), perdida: path.join(aqui, '404.html') } } },
    plugins: [{
      name: 'partes',
      transformIndexHtml: { order: 'pre', handler(html, ctx) {
        const raiz = ctx.path.includes('entrar') ? '../' : './';
        return html.replace(/<!--p:(\w+)-->/g, (_, n) => partes[n]()).replaceAll('<!--marca-->', marca).replaceAll('%RAIZ%', raiz).replaceAll('%APP%', app)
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
        writeFileSync(path.join(fora, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['', 'entrar/'].map((p) => `<url><loc>https://${DOMINIO}/${p}</loc></url>`).join('')}</urlset>\n`);
      }
    }]
  };
});
