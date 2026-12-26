import { expect, test } from '@playwright/test';
import { mockWorkspaceApi, signInAsDemo } from './helpers/mockSupabase';

test('language picker persists Hindi and Arabic and synchronizes page direction', async ({ page }) => {
  await mockWorkspaceApi(page);
  await page.setViewportSize({ width: 320, height: 840 });
  await signInAsDemo(page, 'John Doe');

  const trigger = page.getByRole('button', { name: 'Change language' });
  await trigger.click();
  const picker = page.getByRole('dialog', { name: 'Workspace Language & Region' });
  await expect(picker.getByText('LTR', { exact: true })).toBeVisible();
  await picker.getByRole('button', { name: /العربية/ }).click();

  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveJSProperty('lang', 'ar');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('adminpro_locale'))).toBe('ar');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.setViewportSize({ width: 1024, height: 768 });
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(navigation.getByRole('link', { name: 'لوحة المعلومات' })).toBeVisible();
  await expect(navigation.getByText('نظرة عامة', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Change language' }).click();
  await page.getByRole('dialog', { name: 'Workspace Language & Region' }).getByRole('button', { name: /हिन्दी/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('adminpro_locale'))).toBe('hi');
});

test('RTL workspace data routes stay within narrow and desktop viewports', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockWorkspaceApi(page, {
    products: [{ id: 'rtl-product', name: 'RTL Catalog Item', sku: 'RTL-001', price: 25, stock_quantity: 6, min_stock_level: 2, category_id: null, status: 'active', description: '' }],
  });
  await signInAsDemo(page, 'John Doe');

  await page.getByRole('button', { name: 'Change language' }).click();
  await page.getByRole('dialog', { name: 'Workspace Language & Region' }).getByRole('button', { name: /العربية/ }).click();
  for (const route of ['/products/all/catalog', '/users/all/list', '/reports/sales/daily', '/calendar']) {
    await page.goto(route);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    for (const width of [320, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      if (route === '/products/all/catalog') {
        await expect(page.getByRole('textbox', { name: 'Search products' })).toBeVisible();
      }
      const pageWidth = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: window.innerWidth }));
      expect(pageWidth.document, `RTL ${route} overflowed at ${width}px`).toBeLessThanOrEqual(pageWidth.viewport);
    }
  }
});
