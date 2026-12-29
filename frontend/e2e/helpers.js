import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';

export const PASSWORD = 'Demo-2026-pass';
export const USERS = {
  admin: 'ana.supervisora.demo@zf.com',
  admin2: 'bruno.calidad.demo@zf.com',
  manager: 'patricia.planta.demo@zf.com',
  owner: 'rosa.responsable.demo@zf.com',
  viewer: 'victor.consulta.demo@zf.com',
};
export const session = (role) => fileURLToPath(new URL(`../test-results/.sessions/${role}.json`, import.meta.url));
const LOG = fileURLToPath(new URL('../../backend/tests/.storage/e2e-demo/server.log', import.meta.url));

/** Last two-factor code sent to this person after `from` (position in the console log). */
export async function codeFor(email, from = 0) {
  let code;
  await expect
    .poll(() => {
      code = [...fs.readFileSync(LOG, 'utf8').slice(from).matchAll(/\[DEV 2FA\] \w+ code for (\S+): (\d{6})/g)].filter((m) => m[1] === email).at(-1)?.[2];
      return Boolean(code);
    })
    .toBe(true);
  return code;
}

export async function login(page, email, password = PASSWORD) {
  await page.addInitScript(() => localStorage.setItem('otto:visto', 'si')); // OTTO does not open by itself
  if (!page.url().includes('/login')) await page.goto('/login');
  const from = fs.readFileSync(LOG, 'utf8').length;
  await page.getByLabel('Correo corporativo').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Código de verificación').fill(await codeFor(email, from));
  await page.getByRole('button', { name: 'Verificar e ingresar' }).click();
  await expect(page.getByRole('navigation', { name: 'Menú principal' })).toBeVisible();
}

/** Answer of the API with the session of the page. */
export async function api(page, path) {
  if (page.url() === 'about:blank') await page.goto('/');
  const token = await page.evaluate(() => localStorage.getItem('ap_token'));
  const res = await page.request.get(`/api/v1${path}`, { headers: { Authorization: `Bearer ${token}` } });
  expect(res.ok(), path).toBe(true);
  return (await res.json()).data;
}

export async function findOccurrence(page, name, test = () => true) {
  const year = new Date().getFullYear();
  const items = await api(page, `/occurrences?year=${year}&limit=100`);
  const found = items.find((o) => o.definitionId.name.includes(name) && test(o));
  expect(found, name).toBeTruthy();
  return found;
}

/** OTTO's 3D robot is slow to draw in several windows at once: stories that are not about it go without. */
export const withoutOtto = (context) => context.route('**/vendor/three*.js', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }));

/** Collects everything that must not happen while a page is used. */
export function watchProblems(page) {
  const problems = [];
  page.on('pageerror', (e) => problems.push(`error: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  return problems;
}
