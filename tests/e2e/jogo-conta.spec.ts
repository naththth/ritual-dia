// Fluxo com conta: o app sincroniza, envia a foto, e quem confere é a própria função ritual-jogo, contra um banco de mentira.
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

test.use({ timezoneId: 'America/Sao_Paulo', viewport: { width: 360, height: 780 }, serviceWorkers: 'block' });

const UID = '00000000-0000-4000-8000-000000000001';
const HOJE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const somar = (k: string, n: number) => { const d = new Date(`${k}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Imagem com textura, como uma foto: um BMP montado na hora, com pontos pseudoaleatórios. */
const FOTO = (() => {
  const lado = 200, b = Buffer.alloc(54 + lado * lado * 3);
  b.write('BM'); b.writeUInt32LE(b.length, 2); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14); b.writeInt32LE(lado, 18); b.writeInt32LE(lado, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28);
  for (let i = 54, x = 7; i < b.length; i++) { x = (x * 1103515245 + 12345) % 2147483648; b[i] = (x >> 16) & 255; }
  return { name: 'garrafa.bmp', mimeType: 'image/bmp', buffer: b };
})();

function funcao(): (req: Request) => Promise<Response> {
  const codigo = execFileSync('node_modules/.bin/esbuild', [path.resolve('supabase/functions/ritual-jogo/index.ts'), '--bundle', '--format=iife', '--platform=neutral',
    `--alias:npm:@supabase/supabase-js@2=${path.resolve('tests/e2e/fixtures/supabase-falso.ts')}`, '--log-level=error']).toString();
  let h: any;
  new Function('Deno', codigo)({ serve: (f: any) => (h = f), env: { get: () => 'x' } });
  return h;
}

function novoBanco(plano: string) {
  const banco: any = { uid: UID, plano, linhas: new Map<string, any>(), jogo: null, livre: null, resgates: [] as any[], relogio: 0 };
  banco.guardar = (id: string, kind: string, data: any, deleted = false) => banco.linhas.set(id, { id, kind, user_id: UID, data, deleted, client_updated_at: new Date().toISOString(), server_updated_at: new Date(Date.UTC(2026, 0, 1) + ++banco.relogio * 1000).toISOString() });
  banco.guardar('settings', 'settings', {
    createdAt: 1, onboarded: true, reviewDone: true, autoBrief: false, waterGoalMl: 100, waterPresets: [200, 500], durations: [30, 60], mealTypes: [{ id: 'almoco', label: 'Almoço' }],
    skinProfile: [], foodPrefs: [], owners: [], modules: ['treino', 'dieta', 'pele', 'mente', 'habitos'], consent: { v: '2099-01-01', at: 1 }
  });
  return banco;
}

async function entrar(page: Page, banco: any) {
  (globalThis as any).__bancoDoJogo = banco;
  const servidor = funcao();
  const usuario = { id: UID, email: 'teste@exemplo.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  await page.addInitScript((u) => {
    const exp = Math.floor(Date.now() / 1000) + 86400;
    const jwt = ['{"alg":"HS256","typ":"JWT"}', JSON.stringify({ sub: u.id, exp, role: 'authenticated' }), 'assinatura'].map((p) => btoa(p).replace(/=+$/, '')).join('.');
    localStorage.setItem('sb-bgpnnlumyiqxgkqjicbn-auth-token', JSON.stringify({ access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: u }));
  }, usuario);
  await page.route('**/*.supabase.co/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname;
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
    const json = (b: unknown, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(b) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (p === '/functions/v1/ritual-jogo') {
      const r = await servidor(new Request(req.url(), { method: 'POST', headers: { Authorization: 'Bearer t' }, body: req.postData() }));
      return json(await r.json(), r.status);
    }
    if (p === '/rest/v1/records') {
      if (req.method() === 'POST') { for (const r of [req.postDataJSON()].flat()) banco.guardar(r.id, r.kind, r.data, r.deleted); return json([], 201); }
      const todas = [...banco.linhas.values()].sort((a: any, b: any) => a.server_updated_at.localeCompare(b.server_updated_at));
      const id = url.searchParams.get('id')?.replace('eq.', '');
      if (id && !url.searchParams.get('or')) { const um = todas.find((r: any) => r.id === id) ?? null; return (req.headers()['accept'] ?? '').includes('object') ? json(um) : json(um ? [um] : []); }
      const cursor = (url.searchParams.get('server_updated_at')?.replace('gt.', '') ?? url.searchParams.get('or')?.match(/gt\."([^"]+)"/)?.[1]) ?? '';
      return json(todas.filter((r: any) => r.server_updated_at > cursor));
    }
    if (p === '/rest/v1/rpc/recursos') return json({ links: false, convites: banco.plano === 'dona', plano: banco.plano, livre: !!banco.livre, usos: 0 });
    if (p === '/rest/v1/rpc/admin_painel') return json({ agora: new Date().toISOString(), hoje: HOJE, medicao: false, aberto: false, venda: false, pessoas: [], erros: [], saude: { ok: true }, ia: [], convites: 0, fila: 0, cupons: 1, modelos: [], emails: [] });
    if (p === '/rest/v1/rpc/meus_resgates') return json(banco.resgates);
    if (p === '/rest/v1/rpc/resgates_pendentes') return json(banco.resgates.filter((r: any) => !r.cupom).map((r: any) => ({ ...r, quem: 'teste@exemplo.com' })));
    if (p === '/rest/v1/rpc/enviar_cupom') { const b = req.postDataJSON(); const r = banco.resgates.find((x: any) => x.id === b.p_id); r.cupom = b.p_cupom; return json(true); }
    if (p.startsWith('/auth/')) return json(usuario);
    return json(p.startsWith('/rest/') ? [] : {});
  });
}

test('conta paga: registro e foto sobem, o servidor confere e credita', async ({ page }) => {
  const banco = novoBanco('completo');
  await entrar(page, banco);
  await page.goto('./#/');
  await page.getByTestId('water').click();
  await page.goto('./#/minha-constancia');
  await expect(page.getByTestId('jg-agua')).toContainText('Feito. Foto da garrafa', { timeout: 20000 });
  await page.getByTestId('jg-prova-agua').setInputFiles(FOTO);
  await expect(page.getByTestId('jg-agua')).toContainText('Comprovado', { timeout: 30000 });
  await expect(page.getByTestId('jg-saldo')).toHaveText('10');
  expect(banco.jogo.estado.dias[HOJE]).toMatchObject({ pago: true, provas: ['agua'] });
  expect(Object.values(banco.jogo.estado.fotos)).toEqual([`comprovante:${HOJE}:agua`]);
});

test('conta paga: dia de IA livre, troca por um vale e o código chega', async ({ page }) => {
  const banco = novoBanco('completo');
  // Um histórico longo e fictício, para haver ritos e selos bastantes.
  const itens = ['treino', 'agua', 'mente', 'refeicoes', 'leitura'];
  const dias = Object.fromEntries(Array.from({ length: 250 }, (_, i) => [somar(HOJE, -2 - i), { alvo: itens, feitos: itens, provas: itens, pago: true }]));
  const selos = ['constancia1', 'constancia2', 'constancia3', 'treino1', 'treino2', 'treino3', 'agua1', 'agua2', 'agua3', 'mente1', 'mente2', 'mente3', 'alimentacao1', 'alimentacao2'];
  banco.jogo = { versao: 1, estado: { inicio: somar(HOJE, -251), fechadoAte: somar(HOJE, -2), dias, protetores: 0, protegidos: [], compras: [], trofeus: Object.fromEntries(selos.map((s) => [s, somar(HOJE, -2)])), diasLivres: 1, livres: [], vistas: {}, pagas: {} } };
  await entrar(page, banco);
  await page.goto('./#/minha-constancia');
  await page.getByTestId('jg-livre').click({ timeout: 20000 });
  await page.getByTestId('jg-livre').click();
  await expect(page.getByTestId('constancia-screen')).toContainText('Valendo hoje.');
  expect(banco.livre).toBe(HOJE);
  await page.getByTestId('jg-ir-loja').click();
  await page.getByTestId('jg-trocar-treino').click();
  await page.getByTestId('jg-trocar-treino').click();
  await expect(page.getByTestId('loja-screen')).toContainText('O código aparece aqui');
  expect(banco.resgates).toMatchObject([{ produto: 'treino', ritos: 12000, caminho: 'selos' }]);

  // Quem administra vê o pedido e envia o código.
  banco.plano = 'dona';
  await page.goto('./#/admin/cupons'); await page.reload();
  await page.getByTestId('jg-cupom').fill('VALE-TESTE-123', { timeout: 20000 });
  await page.getByTestId('jg-enviar').click();
  await expect(page.getByTestId('adm-tela-cupons')).toContainText('Nenhum cupom para enviar.');
  await page.goto('./#/loja');
  await expect(page.getByTestId('loja-screen')).toContainText('VALE-TESTE-123');
});
