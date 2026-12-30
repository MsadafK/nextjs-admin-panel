import { expect, test } from '@playwright/test';
import { mockWorkspaceApi, signInAsDemo } from './helpers/mockSupabase';

test('workspace shell exposes AdminPro page metadata and branded favicon', async ({ page }) => {
  await page.goto('/login');
  await expect(page).toHaveTitle('AdminPro — Workspace Dashboard');
  const favicon = page.locator('link[rel="icon"]').first();
  await expect(favicon).toHaveAttribute('href', /favicon\.svg/);
});

async function expectVisibleControlsNamed(page, route) {
  const unnamedControls = await page.locator('input:not([type="hidden"]), select, textarea').evaluateAll((controls) => controls
    .filter((control) => control.getClientRects().length > 0)
    .filter((control) => !control.labels?.length
      && !control.hasAttribute('aria-label')
      && !control.hasAttribute('aria-labelledby'))
    .map((control) => `${control.tagName.toLowerCase()}[type="${control.getAttribute('type') || ''}"] placeholder="${control.getAttribute('placeholder') || ''}"`));

  expect(unnamedControls, `${route} contains visible form controls without accessible names`).toEqual([]);
}

async function scanRouteGroup(page, routes, fixtures) {
  await mockWorkspaceApi(page, fixtures);
  await signInAsDemo(page, 'John Doe');

  for (const route of routes) {
    await test.step(route, async () => {
      await page.goto(route);

      if (route === '/users/all/list') {
        await page.getByRole('button', { name: 'Edit' }).first().click();
      }
      if (route === '/products/categories/manage') {
        await page.getByRole('button', { name: /add category/i }).click();
      }
      if (route === '/products/all/catalog') {
        const row = page.getByRole('row').filter({ hasText: 'Form Scan Product' });
        await row.getByRole('button', { name: /edit/i }).click();
      }

      await expectVisibleControlsNamed(page, route);
    });
  }
}

test('authentication forms give visible controls accessible names', async ({ page }) => {
  for (const route of ['/login', '/signup', '/forgot-password']) {
    await test.step(route, async () => {
      await page.goto(route);
      await expectVisibleControlsNamed(page, route);
    });
  }
});

test('user directory and provisioning forms have accessible names', async ({ page }) => {
  await scanRouteGroup(page, [
    '/users/add/single',
    '/users/add/invite',
    '/users/add/bulk',
    '/users/all/list',
  ]);
});

test('product catalog and category forms have accessible names', async ({ page }) => {
  await scanRouteGroup(page, [
    '/products/add',
    '/products/categories/add',
    '/products/categories/manage',
    '/products/all/catalog',
  ], {
    products: [{
      id: 'form-scan-product',
      name: 'Form Scan Product',
      sku: 'FORM-001',
      price: 25,
      stock_quantity: 8,
      min_stock_level: 2,
      category_id: null,
      status: 'active',
      description: '',
    }],
  });
});

test('workspace scheduling, messaging, and settings forms have accessible names', async ({ page }) => {
  await scanRouteGroup(page, [
    '/calendar/add',
    '/messages/compose',
    '/messages/create',
    '/settings',
  ]);
});

test('security and import forms have accessible names', async ({ page }) => {
  await scanRouteGroup(page, [
    '/security/permissions/access',
    '/security/permissions/roles',
    '/security/permissions/users',
    '/security/api-keys/generate',
    '/reports/import/data',
  ]);
});
