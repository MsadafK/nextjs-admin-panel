import { expect, test } from '@playwright/test';
import { mockWorkspaceApi, signInAsDemo } from './helpers/mockSupabase';

const formRoutes = [
  '/users/add/single',
  '/users/add/invite',
  '/users/add/bulk',
  '/products/add',
  '/products/categories/add',
  '/calendar/add',
  '/messages/compose',
  '/settings',
  '/security/permissions/access',
  '/security/api-keys/generate',
  '/reports/import/data',
];

test('primary workspace forms give visible controls accessible names', async ({ page }) => {
  await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');

  for (const route of formRoutes) {
    await page.goto(route);
    const unnamedControls = await page.locator('input:not([type="hidden"]), select, textarea').evaluateAll((controls) => controls
      .filter((control) => control.getClientRects().length > 0)
      .filter((control) => !control.labels?.length
        && !control.hasAttribute('aria-label')
        && !control.hasAttribute('aria-labelledby'))
      .map((control) => `${control.tagName.toLowerCase()}[type="${control.getAttribute('type') || ''}"] placeholder="${control.getAttribute('placeholder') || ''}"`));

    expect(unnamedControls, `${route} contains visible form controls without accessible names`).toEqual([]);
  }
});
