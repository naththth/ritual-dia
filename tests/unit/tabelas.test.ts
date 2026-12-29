import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import { loadTabelas, loadMarcas, lookupBarcode, paraFoto, searchList, searchMarcas, searchTabelas, temTabela } from '../../src/domain/nutrition';

const ler = (u: string) => JSON.parse(fs.readFileSync(`public/data/${/data\/([a-z]+)\.json/.exec(u)![1]}.json`, 'utf8'));
const local = () => vi.stubGlobal('fetch', vi.fn(async (u: string) => {
  if (!/\/data\//.test(String(u))) return { ok: false, json: async () => null } as any;
  return { ok: true, clone() { return this; }, json: async () => ler(String(u)) } as any;
}));
afterEach(() => vi.unstubAllGlobals());

describe('tabelas de alimentos', () => {
  it('junta TACO, IBGE e USDA, todas com energia e macros', async () => {
    local();
    const all = await loadTabelas();
    expect(all.length).toBeGreaterThan(2000);
    for (const t of all) {
      expect(t.n, t.name).toBeTruthy();
      expect([t.n!.kcal, t.n!.p, t.n!.c, t.n!.f].every((v) => Number.isFinite(v) && v >= 0), t.name).toBe(true);
      expect(t.n!.kcal, t.name).toBeLessThanOrEqual(902);
    }
    expect(new Set(all.map((t) => t.id)).size).toBe(all.length);
    const refs = all.filter((t) => t.ref).map((t) => t.ref);
    expect(new Set(refs).size).toBe(refs.length);
  });
  it('acha o que a TACO não tinha, com a grafia que a pessoa usa', async () => {
    local();
    const all = await loadTabelas();
    const acha = (q: string) => searchList(all, q, (t) => t.name, 8).map((t) => t.name).join(' | ');
    expect(acha('hommus')).toMatch(/Homus/);
    expect(acha('nigiri salmão')).toMatch(/Niguiri de salmão/);
    expect(acha('esfiha de carne')).toMatch(/Esfirra de carne/);
    expect(acha('peito de frango')).toMatch(/[Ff]rango/);
    expect(acha('ovos mexidos')).toMatch(/Ovo mexido/);
    expect(acha('tilápia grelhada')).toMatch(/Tilápia, grelhada/);
    expect(acha('pão francês')).toMatch(/^Pão, trigo, francês/);
  });
  it('abre com o comum do dia a dia', async () => {
    local();
    const all = await loadTabelas();
    const p = (q: string) => searchTabelas(all, q)[0].name;
    expect(p('arroz')).toMatch(/^Arroz, .*cozido/);
    expect(p('feijão')).toMatch(/cozido/);
    expect(p('ovo')).toMatch(/^Ovo/);
    expect(p('leite')).toMatch(/^Leite de vaca/);
  });
  it('põe a palavra inteira antes do pedaço de palavra', () => {
    expect(searchList(['Molho ao povo', 'Novo doce', 'Pão com ovo'], 'ovo', (x) => x)[0]).toBe('Pão com ovo');
  });
  it('a lista da foto cabe no pedido à IA', async () => {
    local();
    const l = paraFoto(await loadTabelas());
    expect(l.map((t) => `${t.id}|${t.name}`).join('\n').length).toBeLessThan(60000);
    expect(l.some((t) => t.src === 'ibge') && l.some((t) => t.src === 'usda')).toBe(true);
  });
});

describe('marcas', () => {
  it('a base do app só tem produto com tabela', async () => {
    local();
    const m = await loadMarcas();
    expect(m.length).toBeGreaterThan(20000);
    expect(m.every(temTabela)).toBe(true);
    expect((await searchMarcas('leite zymil')).length).toBeGreaterThan(0);
  });
  it('produto sem energia não aparece; zero de verdade aparece', () => {
    expect(temTabela({ code: '1', name: 'x', n: null })).toBe(false);
    expect(temTabela({ code: '1', name: 'x', n: { kcal: 0, p: 10, c: 0, f: 0 } })).toBe(false);
    expect(temTabela({ code: '1', name: 'água', n: { kcal: 0, p: 0, c: 0, f: 0 } })).toBe(true);
  });
  it('código com tabela sabidamente errada não passa pelo leitor', async () => {
    const errado = ler('data/marcas.json').errados[0];
    vi.stubGlobal('fetch', vi.fn(async (u: string) => ({ ok: true, json: async () => (/\/data\//.test(u) ? ler(u) : { product: { product_name: 'X', nutriments: { 'energy-kcal_100g': 75, proteins_100g: 2 } } }) }) as any));
    expect((await lookupBarcode(errado))?.n ?? null).toBeNull();
  });
  it('código de barras usa a base quando a internet não tem a tabela', async () => {
    local();
    const um = (await loadMarcas())[0];
    expect((await lookupBarcode(um.code))?.n?.kcal).toBe(um.n!.kcal);
  });
});
