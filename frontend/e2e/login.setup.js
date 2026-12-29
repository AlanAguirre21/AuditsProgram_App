import { test as setup } from '@playwright/test';
import { login, session, USERS } from './helpers.js';

for (const [role, email] of Object.entries(USERS)) {
  setup(`sign in as ${role} with the two-factor code`, async ({ page }) => {
    await login(page, email);
    await page.context().storageState({ path: session(role) });
  });
}
