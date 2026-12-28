// Gera src/styles/escuro.css a partir das paletas claras: mesmo matiz, claro e escuro trocam de lugar.
// Uso: node scripts/paletas-escuras.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const app = readFileSync('src/styles/app.css', 'utf8'), pal = readFileSync('src/styles/paletas.css', 'utf8');
const ler = (t) => Object.fromEntries([...t.matchAll(/--([a-z0-9-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
const base = ler(app.slice(app.indexOf(':root {'), app.indexOf('color-scheme: light;')));
const todas = { terra: base };
for (const m of pal.matchAll(/data-paleta='([a-z]+)'\]\s*\{([^}]*)\}/g)) todas[m[1]] = { ...base, ...todas[m[1]], ...ler(m[2]) };
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const oklch = (h) => { const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, B), Math.atan2(B, a)]; };
const rgb = (L, C, H) => { const a = C * Math.cos(H), b = C * Math.sin(H), l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]; };
const hex = (L, C, H) => { let c = C, v = rgb(L, c, H); while (c > 0 && v.some((x) => x < -0.0005 || x > 1.0005)) { c -= 0.004; v = rgb(L, Math.max(c, 0), H); } return '#' + v.map((x) => Math.round(255 * gam(Math.min(1, Math.max(0, x)))).toString(16).padStart(2, '0')).join('').toUpperCase(); };
/** [de qual cor vem o matiz, claridade, quanto da saturação fica, teto da saturação] */
const REGRA = {
  paper: ['ink', 0.19, 0.7, 0.036], 'paper-2': ['ink', 0.31, 0.75, 0.048], card: ['ink', 0.245, 0.72, 0.043], ink: ['paper', 0.94, 0.6, 0.018], 'ink-2': ['paper-2', 0.8, 0.7, 0.03], 'ink-3': ['paper-2', 0.68, 0.7, 0.03],
  wine: ['wine', 0.74, 0.85, 0.15], 'wine-m': ['wine-m', 0.7, 0.9, 0.15], 'wine-3': ['wine-3', 0.79, 0.8, 0.14], 'wine-2': ['wine-2', 0.62, 0.9, 0.14], 'wine-ink': ['wine', 0.2, 0.3, 0.04], 'wine-txt': ['wine', 0.77, 0.9, 0.15],
  rose: ['rose', 0.36, 1.1, 0.07], 'rose-2': ['rose-2', 0.68, 1, 0.11], 'rose-ink': ['rose', 0.92, 0.7, 0.05],
  honey: ['honey', 0.41, 0.6, 0.085], 'honey-2': ['honey-2', 0.77, 0.9, 0.13], 'honey-ink': ['honey', 0.93, 0.5, 0.07], 'honey-soft': ['honey-soft', 0.36, 0.6, 0.07],
  blue: ['blue-ink', 0.36, 0.8, 0.05], 'blue-2': ['blue-2', 0.68, 1, 0.09], 'blue-ink': ['blue', 0.9, 1, 0.05], 'blue-soft': ['blue-ink', 0.27, 0.6, 0.035], 'blue-soft-2': ['blue-ink', 0.3, 0.6, 0.04],
  olive: ['olive-2', 0.37, 0.8, 0.055], 'olive-2': ['olive-2', 0.7, 1, 0.1], 'olive-ink': ['olive', 0.92, 0.7, 0.06], 'plum-ink': ['plum-ink', 0.93, 1, 0.04],
  lilac: ['lilac-ink', 0.38, 0.8, 0.07], 'lilac-ink': ['lilac', 0.9, 1, 0.05], peach: ['peach-2', 0.42, 0.7, 0.085], 'peach-2': ['peach-2', 0.7, 0.9, 0.14], 'peach-ink': ['peach', 0.93, 0.6, 0.05],
  alert: ['alert', 0.72, 0.85, 0.15], ok: ['ok', 0.78, 1, 0.12]
};
let out = '/* Gerado por scripts/paletas-escuras.mjs. Não edite à mão: mude a regra e rode de novo. Contraste conferido em tests/unit/modular.test.ts. */\n';
for (const [id, c] of Object.entries(todas)) {
  out += `:root${id === 'terra' ? '' : `[data-paleta='${id}']`}[data-tema='escuro'] {\n  color-scheme: dark;\n`;
  for (const [k, [de, L, f, teto]] of Object.entries(REGRA)) { const [, C, H] = oklch(c[de] ?? base[de]); out += `  --${k}: ${hex(L, Math.min(C * f, teto), H)};\n`; }
  const [, C, H] = oklch(c.plum); out += `  --plum: ${hex(0.31, Math.min(C, 0.08), H)};\n  --sombra-cor: #000;\n  --veu: rgb(255 255 255 / .17);\n  --mac-p: #E08A9A; --mac-c: #E3B54A; --mac-ct: #E3B54A; --mac-f: #93A9DC; --mac-ft: #A9BBE6;\n  --line: color-mix(in srgb, var(--ink) 15%, transparent);\n  --line-2: color-mix(in srgb, var(--ink) 27%, transparent);\n}\n`;
}
// Peças que já são escuras no tema claro (heróis, avisos, cartões de tinta) ficam como são: recebem de volta as cores claras.
const FIXAS = '.set-account, .bt-train, .wk-team2, .wk-sleep, .cc-hero, .wt-hero, .ritual-hero, .hero2, .read-hero, .ck-mood, .cf-sum, .fixa, .pt-why, .cena-sono, .cena-cores, .toast';
for (const [id, c] of Object.entries(todas)) out += `:root${id === 'terra' ? '' : `[data-paleta='${id}']`}[data-tema='escuro'] :is(${FIXAS}) {\n${Object.entries(c).map(([k, v]) => `  --${k}: ${v};`).join('\n')}\n  --veu: #fff;\n}\n`;
writeFileSync('src/styles/escuro.css', out);
