import { expect, test } from '@playwright/test';
import { mockWorkspaceApi, signInAsDemo } from './helpers/mockSupabase';

test('mobile sidebar is an accessible keyboard-contained dialog', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');

  const openButton = page.getByRole('button', { name: 'Open sidebar' });
  const closedSidebar = page.locator('aside[aria-hidden="true"]');
  await expect(closedSidebar).toHaveAttribute('inert', '');

  await openButton.click();
  const dialog = page.getByRole('dialog', { name: 'Workspace navigation' });
  const closeButton = dialog.getByRole('button', { name: 'Close sidebar' });
  await expect(dialog).toBeVisible();
  await expect(closeButton).toBeFocused();

  const lastFocusable = dialog.locator('a[href], button:not([disabled])').last();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(lastFocusable).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(page.locator('aside[aria-hidden="true"]')).toHaveAttribute('inert', '');
  await expect(openButton).toBeFocused();
});
