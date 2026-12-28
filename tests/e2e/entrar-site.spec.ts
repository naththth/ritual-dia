import { test, expect } from '@playwright/test';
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
  await page.route('https://app.rittuapp.com.br/**', async (r) => { const u = new URL(r.request().url()); return r.fulfill({ response: await page.request.get(`http://localhost:4174${u.pathname}${u.search}`) }); });
  await page.goto('https://app.rittuapp.com.br/'); await expect(page.getByRole('button', { name: 'Entrar com Google' })).toBeVisible();
  await expect(page.getByTestId('start-novo')).toHaveCount(0); await expect(page.getByTestId('start-local')).toHaveCount(0); await expect(page.getByTestId('pedir-convite')).toBeVisible();
});
