/** Complete stories, each with the people who really take part in them. */
import { expect, test } from '@playwright/test';
import { api, codeFor, findOccurrence, login, session, withoutOtto } from './helpers.js';

const open = [];
test.afterEach(async () => {
  for (const context of open.splice(0)) await context.close();
});

/** A window of someone who is already signed in. */
async function as(browser, role) {
  const context = await browser.newContext({ storageState: session(role) });
  open.push(context);
  await withoutOtto(context);
  return context.newPage();
}
const status = (page, text) => page.locator('[data-tour="auditoria-detalle"]').getByText(text).first();
const PDF = { name: 'evidencia ñ.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 prueba') };

test('an audit from evidence to validation', async ({ browser }) => {
  const rosa = await as(browser, 'owner');
  const occ = await findOccurrence(rosa, 'Torque Process Audit', (o) => o.status === 'PROGRAMADA');
  await rosa.goto(`/occurrences/${occ._id}`);

  await rosa.getByRole('button', { name: 'Registrar realizada' }).click();
  const dialog = rosa.getByRole('dialog');
  await expect(dialog.getByText('requiere evidencia')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Enviar a validación' })).toBeDisabled();
  await rosa.keyboard.press('Escape');

  await rosa.locator('input[type=file]').setInputFiles({ name: 'programa.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
  await expect(rosa.getByText('Tipo de archivo no permitido')).toBeVisible();
  await rosa.locator('input[type=file]').setInputFiles(PDF);
  await expect(rosa.getByText('Evidencia (1)')).toBeVisible();

  await rosa.getByRole('button', { name: 'Registrar realizada' }).click();
  await dialog.getByLabel('Menores').fill('2');
  await dialog.getByLabel('Resumen de hallazgos').fill('Dos hallazgos menores');
  await dialog.getByRole('button', { name: 'Enviar a validación' }).click();
  await expect(status(rosa, 'En validación')).toBeVisible();
  await expect(rosa.getByRole('button', { name: 'Validar' })).toHaveCount(0);

  const ana = await as(browser, 'admin');
  await ana.goto('/validations');
  await ana.getByRole('row', { name: /Torque Process Audit/ }).click();
  const download = ana.waitForEvent('download');
  await ana.getByRole('button', { name: `Descargar ${PDF.name}` }).click();
  expect((await download).suggestedFilename()).toBe(PDF.name);
  await ana.getByRole('button', { name: 'Validar' }).click();
  await ana.getByRole('dialog').getByRole('button', { name: 'Validar' }).click();
  await expect(ana.locator('[data-tour="auditoria-detalle"]').getByText(/Realizada/).first()).toBeVisible();

  const victor = await as(browser, 'viewer');
  await victor.goto(`/occurrences/${occ._id}`);
  await expect(victor.locator('[data-tour="auditoria-detalle"]').getByText(/Realizada/).first()).toBeVisible();
  for (const name of ['Validar', 'Reabrir', 'Cancelar', 'Reasignar']) await expect(victor.getByRole('button', { name })).toHaveCount(0);
});

test('a reschedule is requested by the owner and approved by the administrator', async ({ browser }) => {
  const rosa = await as(browser, 'owner');
  const occ = await findOccurrence(rosa, 'Welding System Assessment', (o) => o.status === 'PROGRAMADA');
  const newDate = `${occ.year}-06-15`;
  await rosa.goto(`/occurrences/${occ._id}`);
  await rosa.getByRole('button', { name: 'Solicitar reprogramación' }).click();
  await rosa.getByLabel('Nueva fecha').fill(newDate);
  await rosa.getByLabel('Motivo').fill('El equipo estará en mantenimiento esa semana');
  await rosa.getByRole('dialog').locator('button[type=submit]').click();
  await expect(rosa.getByText('Reprogramación pendiente de aprobación')).toBeVisible();

  const bruno = await as(browser, 'admin2');
  await bruno.goto(`/occurrences/${occ._id}`);
  await bruno.getByRole('button', { name: 'Aprobar reprogramación' }).click();
  await bruno.getByRole('dialog').getByRole('button', { name: 'Aprobar' }).click();
  await expect(bruno.getByText('↻ Reprogramada')).toBeVisible();
  expect((await api(bruno, `/occurrences/${occ._id}`)).dueDate.slice(0, 10)).toBe(newDate);
});

test('the administrator creates an audit, and hostile text is shown as text', async ({ browser }) => {
  const page = await as(browser, 'admin');
  const name = 'E2E <img src=x onerror="window.__xss=1">';
  await page.goto('/audits/new');
  await page.getByRole('button', { name: 'Crear auditoría' }).click();
  await expect(page.getByText('Selecciona el tipo')).toBeVisible(); // required fields

  const fill = async (code) => {
    await page.getByLabel('Número (#)').fill(String(code));
    await page.getByLabel('Tipo de auditoría').selectOption('PROCESOS');
    await page.getByLabel('Nombre de la auditoría').fill(name);
    await page.getByLabel('Norma / requerimiento').fill('VDA 6.3');
    await page.getByLabel('Requerido por').fill('VW, Audi');
    await page.getByLabel('Grupo responsable').selectOption({ label: 'Equipo Soldadura' });
    await page.getByLabel('Responsable (recibe recordatorios)').selectOption({ label: 'Rosa Responsable' });
    await page.getByLabel('Nombre del ejecutor').fill('Equipo Soldadura');
  };
  await fill(101); // already used by the demo data
  for (const month of [/^mar/i, /^dic/i]) await page.getByRole('button', { name: month }).click();
  await page.getByRole('button', { name: 'Crear auditoría' }).click();
  await expect(page.getByText(/Ya existe la auditoría #101/)).toBeVisible();
  await page.getByLabel('Número (#)').fill('990');
  await page.getByRole('button', { name: 'Crear auditoría' }).click();
  await expect(page).toHaveURL(/\/audits\/[a-f\d]{24}$/);
  await expect(page.getByRole('heading', { name })).toBeVisible();

  const id = page.url().split('/').at(-1);
  const saved = await api(page, `/audits/${id}`);
  expect(saved.requiredBy).toEqual(['VW', 'Audi']);
  expect(saved.occurrences.map((o) => o.dueDate.slice(5, 7))).toEqual(['03', '12']);
  for (const url of ['/audits', '/program', `/occurrences/${saved.occurrences[0]._id}`, '/admin/changelog']) {
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  }
});

test('non-working days are added and removed', async ({ browser }) => {
  const page = await as(browser, 'admin');
  await page.goto('/admin/calendar');
  await page.getByLabel('Fecha').fill(`${new Date().getFullYear()}-08-20`);
  await page.getByLabel('Descripción').fill('Paro E2E');
  await page.getByRole('button', { name: 'Agregar' }).click();
  const row = page.getByRole('row', { name: /Paro E2E/ });
  await expect(row).toBeVisible();
  await page.reload();
  await row.getByRole('button', { name: 'Eliminar' }).click();
  await expect(row).toHaveCount(0);
});

test('someone registers, signs in and recovers the password', async ({ page }) => {
  const email = 'nueva.persona.e2e@zf.com';
  await page.goto('/register');
  await page.getByLabel('Nombre completo').fill('Nueva Persona');
  await page.getByLabel('Correo corporativo').fill(email);
  await page.getByLabel('Contraseña', { exact: false }).first().fill('Clave-segura-1');
  await page.getByLabel('Confirmar contraseña').fill('Clave-segura-1');
  await page.locator('button[type=submit]').click();
  await expect(page.getByText('Cuenta creada')).toBeVisible();
  await login(page, email, 'Clave-segura-1');
  await expect(page.getByRole('link', { name: 'Usuarios' })).toHaveCount(0);

  await page.getByRole('button', { name: /sesión|salir/i }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.request.post('/api/v1/auth/forgot-password', { data: { email } });
  const reset = await page.request.post('/api/v1/auth/reset-password', { data: { email, code: await codeFor(email), password: 'Clave-segura-2' } });
  expect(reset.status()).toBe(200);
  await login(page, email, 'Clave-segura-2');
});

test('reports are downloaded in Excel and PDF', async ({ browser }) => {
  const page = await as(browser, 'manager');
  await page.goto('/reports');
  for (const [name, start] of [[/excel/i, 'PK'], [/pdf/i, '%PDF']]) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()]);
    const chunks = [];
    for await (const c of await download.createReadStream()) chunks.push(c);
    const file = Buffer.concat(chunks);
    expect(file.subarray(0, start.length).toString()).toBe(start);
    expect(file.length).toBeGreaterThan(2000);
  }
});
