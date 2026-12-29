/** Signing in, signing out and what happens around the session. */
import { expect, test } from '@playwright/test';
import { session, withoutOtto } from './helpers.js';

test.beforeEach(({ context }) => withoutOtto(context));

test('a page asked for without a session goes to the login and keeps the address', async ({ page }) => {
  await page.goto('/reports?year=2026');
  await expect(page).toHaveURL(/\/login\?next=%2Freports%3Fyear%3D2026/);
});

test('five wrong passwords block the sixth attempt', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Correo corporativo').fill('ines.inactiva.demo@zf.com');
  await page.getByLabel('Contraseña').fill('Equivocada-1');
  for (let i = 0; i < 5; i += 1) {
    const answer = page.waitForResponse('**/auth/login');
    await page.getByRole('button', { name: 'Continuar' }).click();
    expect((await answer).status()).toBe(401);
    await expect(page.getByText('Correo o contraseña incorrectos')).toBeVisible();
  }
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText('Demasiados intentos')).toBeVisible();
});

test('an invalid session goes back to the login', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ap_token', 'no.es.valido'));
  await page.goto('/program');
  await expect(page).toHaveURL(/\/login/);
});

test('the server being down is explained, not a blank page', async ({ page }) => {
  await page.goto('/login');
  await page.route('**/api/v1/**', (r) => r.abort());
  await page.getByLabel('Correo corporativo').fill('ana.supervisora.demo@zf.com');
  await page.getByLabel('Contraseña').fill('x');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText('No hay conexión con el servidor')).toBeVisible();
});

test.describe('signed in', () => {
  test.use({ storageState: session('viewer') });
  for (const next of ['//example.com', '/\\example.com', 'https://example.com', 'javascript:alert(1)']) {
    test(`?next=${next} never leaves the app`, async ({ page }) => {
      await page.route('**://example.com/**', (r) => r.fulfill({ body: 'outside' }));
      await page.goto(`/login?next=${encodeURIComponent(next)}`);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(500);
      expect(new URL(page.url()).host).toBe('localhost:3048');
      await expect(page.getByRole('navigation', { name: 'Menú principal' })).toBeVisible();
    });
  }
});
