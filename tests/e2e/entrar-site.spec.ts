import { test, expect, type Page } from '@playwright/test';
const noAr = (page: Page) => page.route('https://app.rittuapp.com.br/**', async (r) => { const u = new URL(r.request().url()); try { await r.fulfill({ response: await page.request.get(`http://localhost:4174${u.pathname}${u.search}`) }); } catch { /* o teste acabou no meio de um arquivo */ } });
// O site abre o app com ?entrar=google (contratação, em site/assinar): vai uma vez ao Google, e voltar ou recarregar não repete.
test('vindo do site, segue direto para o Google e não entra em laço', async ({ page }) => {
  const idas: string[] = [];
  await page.route('**/auth/v1/authorize**', (r) => { idas.push(r.request().url()); return r.fulfill({ contentType: 'text/html', body: '<p>Google</p>' }); });
  await page.goto('./?entrar=google'); await expect(page.getByText('Google', { exact: true })).toBeVisible();
  expect(idas).toHaveLength(1);
  const volta = new URL(idas[0]).searchParams; expect(volta.get('provider')).toBe('google'); expect(volta.get('redirect_to')).toBe('http://localhost:4174/');
  await page.goBack(); await expect(page.getByTestId('onboarding')).toBeVisible(); await page.reload(); await expect(page.getByTestId('onboarding')).toBeVisible();
  expect(page.url()).not.toContain('entrar'); expect(idas).toHaveLength(1);
});
test('sem o pedido do site, o app abre normalmente', async ({ page }) => {
  let foi = 0; await page.route('**/auth/v1/authorize**', (r) => { foi++; return r.abort(); });
  await page.goto('./?app=1'); await expect(page.getByTestId('onboarding')).toBeVisible(); await expect(page.getByTestId('onboarding')).toContainText('Bom te ver'); await expect(page.getByTestId('pedir-convite')).toHaveAttribute('href', 'https://rittuapp.com.br/convite/'); await page.waitForTimeout(500); expect(foi).toBe(0);
});
test('no endereço publicado, só se entra com conta', async ({ page }) => {
  await noAr(page);
  await page.goto('https://app.rittuapp.com.br/'); await expect(page.getByRole('button', { name: 'Entrar com Google' })).toBeVisible();
  await expect(page.getByTestId('start-novo')).toHaveCount(0); await expect(page.getByTestId('start-local')).toHaveCount(0); await expect(page.getByTestId('pedir-convite')).toBeVisible();
});
test('no endereço publicado, o Google volta direto para o app e a prova sai do endereço', async ({ page }) => {
  let pedido: URLSearchParams | undefined, enviado: any; let recusa = false;
  await noAr(page);
  await page.route('https://accounts.google.com/**', (r) => { pedido = new URL(r.request().url()).searchParams; return r.fulfill({ contentType: 'text/html', body: `<script>location.replace('https://app.rittuapp.com.br/#id_token=prova&state=${pedido.get('state')}')</script>` }); });
  await page.route('**/auth/v1/token?grant_type=id_token', (r) => { enviado = r.request().postDataJSON(); return recusa ? r.fulfill({ status: 500, json: { code: 500, msg: 'Database error saving new user' } }) : r.fulfill({ json: { access_token: 'a.b.c', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'pessoa@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } } }); });
  await page.route('**/rest/v1/**', (r) => r.fulfill({ json: [] })); await page.route('**/functions/v1/**', (r) => r.fulfill({ json: {} }));
  recusa = true;
  await page.goto('https://app.rittuapp.com.br/'); await page.getByRole('button', { name: 'Entrar com Google' }).click();
  await expect(page.getByText('Esse e-mail ainda não foi convidado', { exact: false })).toBeVisible(); expect(page.url()).not.toContain('id_token');
  expect(pedido!.get('redirect_uri')).toBe('https://app.rittuapp.com.br/'); expect(pedido!.get('response_type')).toBe('id_token');
  // O Google recebe só o resumo do código; o Supabase recebe o código e compara os dois.
  const { createHash } = await import('node:crypto'); expect(createHash('sha256').update(enviado.nonce).digest('hex')).toBe(pedido!.get('nonce'));
  recusa = false; await page.getByRole('button', { name: 'Entrar com Google' }).click();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some((k) => k.includes('auth-token'))).catch(() => false)).toBe(true); expect(enviado.id_token).toBe('prova'); await expect(page.getByTestId('onboarding')).toHaveCount(0); expect(page.url()).not.toContain('id_token');
  expect(await page.evaluate(() => localStorage.getItem('rittu:login'))).toBeNull();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
test('cancelar no Google volta à entrada, com aviso e endereço limpo', async ({ page }) => {
  await noAr(page); await page.route('https://accounts.google.com/**', (r) => { const s = new URL(r.request().url()).searchParams.get('state'); return r.fulfill({ contentType: 'text/html', body: `<script>location.replace('https://app.rittuapp.com.br/#error=access_denied&state=${s}')</script>` }); });
  await page.goto('https://app.rittuapp.com.br/'); await page.getByRole('button', { name: 'Entrar com Google' }).click();
  await expect(page.getByText('Não consegui entrar com Google')).toBeVisible(); await expect(page.getByTestId('onboarding')).toBeVisible(); expect(page.url()).toBe('https://app.rittuapp.com.br/#/');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
test('se o Google recusar a ida direta, o toque seguinte entra pelo caminho antigo', async ({ page }) => {
  await noAr(page); let antigo = 0; await page.route('https://accounts.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<p>Erro 400</p>' })); await page.route('**/auth/v1/authorize**', (r) => { antigo++; return r.fulfill({ contentType: 'text/html', body: '<p>Supabase</p>' }); });
  await page.goto('https://app.rittuapp.com.br/'); await page.getByRole('button', { name: 'Entrar com Google' }).click(); await expect(page.getByText('Erro 400')).toBeVisible(); expect(antigo).toBe(0);
  await page.goto('https://app.rittuapp.com.br/'); await page.getByRole('button', { name: 'Entrar com Google' }).click(); await expect(page.getByText('Supabase')).toBeVisible(); expect(antigo).toBe(1);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
