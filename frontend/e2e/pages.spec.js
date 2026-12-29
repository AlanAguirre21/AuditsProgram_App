/** Every page, for every role: it loads without errors, respects the role, fits a phone and is accessible. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { findOccurrence, session, watchProblems, withoutOtto } from './helpers.js';

const ALL = ['admin', 'manager', 'owner', 'viewer'];
const ADMIN = ['admin'];
const PAGES = [
  ['/', ALL], ['/program', ALL], ['/profile', ALL], ['/my-audits', ['admin', 'manager', 'owner']], ['/audits', ['admin', 'manager', 'viewer']], ['/reports', ['admin', 'manager']],
  ['/validations', ADMIN], ['/audits/new', ADMIN], ['/admin/users', ADMIN], ['/admin/groups', ADMIN], ['/admin/calendar', ADMIN], ['/admin/import', ADMIN], ['/admin/changelog', ADMIN],
  ['/admin/notification-rules', ADMIN], ['/admin/notifications', ADMIN], ['/admin/settings', ADMIN], ['/admin/otto-questions', ADMIN],
];
// Known and accepted for now, a design decision: white text on the brand's blue (4.0:1) and orange (2.1:1)
// buttons and badges. The minimum is 4.5:1.
const KNOWN = (id, node) => id === 'color-contrast' && ['#007aff', '#ff9f0a'].includes(node.any[0]?.data?.bgColor);
const ready = async (page, url) => {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
};

for (const role of ALL) {
  test.describe(role, () => {
    test.use({ storageState: session(role) });
    test('opens only the pages of the role, without errors', async ({ page, context }) => {
      test.setTimeout(240_000);
      if (role !== 'owner') await withoutOtto(context); // once with OTTO is enough
      const problems = watchProblems(page);
      for (const [url, roles] of PAGES) {
        await ready(page, url);
        if (roles.includes(role)) {
          expect(new URL(page.url()).pathname, url).toBe(url);
          await expect(page.locator('main h1, main h2').first(), url).toBeVisible();
        } else expect(new URL(page.url()).pathname, url).toBe('/403');
      }
      const occ = await findOccurrence(page, 'Warranty');
      await ready(page, `/occurrences/${occ._id}`);
      await expect(page.getByRole('heading', { name: /Warranty/ })).toBeVisible();
      expect(problems).toEqual([]);
    });
  });
}

test.describe('administrator', () => {
  test.use({ storageState: session('admin') });

  test('every page fits a phone', async ({ page, context }) => {
    test.setTimeout(240_000);
    await withoutOtto(context);
    await page.setViewportSize({ width: 390, height: 844 });
    const wide = [];
    for (const [url] of PAGES) {
      await ready(page, url);
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (extra > 1) wide.push(`${url}: ${extra}px`);
    }
    expect(wide).toEqual([]);
    await page.getByRole('button', { name: 'Abrir menú' }).click();
    await page.locator('[data-mobile-menu]').getByRole('link', { name: /Usuarios/ }).click();
    await expect(page).toHaveURL(/\/admin\/users/);
  });

  test('no serious accessibility problems (WCAG 2 A/AA)', async ({ page, context }) => {
    test.setTimeout(360_000);
    await withoutOtto(context);
    const found = {};
    for (const [url] of [...PAGES, [`/occurrences/${(await findOccurrence(page, 'Warranty'))._id}`]]) {
      await ready(page, url);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      for (const v of violations.filter((x) => ['serious', 'critical'].includes(x.impact))) {
        const nodes = v.nodes.filter((n) => !KNOWN(v.id, n));
        if (nodes.length) (found[`${v.id} (${v.impact})`] ??= []).push(`${url} ×${nodes.length} e.g. ${nodes[0].html.slice(0, 200)} ${JSON.stringify(nodes[0].any[0]?.data ?? '')}`);
      }
    }
    expect(found).toEqual({});
  });
});
