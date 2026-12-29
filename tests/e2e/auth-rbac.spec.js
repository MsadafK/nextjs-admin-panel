import { expect, test } from '@playwright/test';
import { mockWorkspaceApi, signInAsDemo, switchDemoRole } from './helpers/mockSupabase';

const authUser = ({ id = '00000000-0000-4000-8000-000000000099', email, name }) => ({
  id,
  aud: 'authenticated',
  role: 'authenticated',
  email,
  email_confirmed_at: '2026-01-15T10:00:00.000Z',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { full_name: name, role: 'user', department: 'Engineering' },
  created_at: '2026-01-15T10:00:00.000Z',
});

const authSession = (user) => ({
  access_token: 'isolated-e2e-access-token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  refresh_token: 'isolated-e2e-refresh-token',
  user,
});

test('email login shows a clear error for invalid credentials', async ({ page }) => {
  await page.route('**/auth/v1/token**', (route) => route.fulfill({
    status: 400,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials' }),
  }));

  await page.goto('/login');
  await page.getByLabel('Email Address').fill('unknown@example.test');
  await page.locator('input[autocomplete="current-password"]').fill('wrong-password');
  await page.getByRole('button', { name: 'Sign In to Workspace' }).click();

  await expect(page.getByText('Invalid login credentials', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test('not found page exposes a useful page heading to assistive technology', async ({ page }) => {
  await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');
  await page.goto('/this-route-does-not-exist');

  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Go to Dashboard/ })).toBeVisible();
});

test('email login accepts a matching Auth identity and workspace profile', async ({ page }) => {
  const user = authUser({ email: 'e2e.member@example.test', name: 'E2E Member' });
  const session = authSession(user);
  const api = await mockWorkspaceApi(page, {
    users: [{ id: user.id, full_name: 'E2E Member', email: user.email, role: 'user', department: 'Engineering', status: 'active', is_deleted: false }],
  });
  await page.route('**/auth/v1/token**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...session, user }) }));

  await page.goto('/login');
  await page.getByLabel('Email Address').fill(user.email);
  await page.locator('input[autocomplete="current-password"]').fill('ValidPassword123');
  await page.getByRole('button', { name: 'Sign In to Workspace' }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('group', { name: 'Sidebar signed-in user' })).toContainText('E2E Member');
  expect(api.writes.some((write) => write.table === 'audit_logs' && write.method === 'POST')).toBeTruthy();
});

test('signup creates a user through the isolated API and reports duplicate email errors', async ({ page }) => {
  const api = await mockWorkspaceApi(page);
  const email = 'new.member@example.test';
  const id = '00000000-0000-4000-8000-000000000099';
  const user = authUser({ id, email, name: 'New Member' });
  const session = authSession(user);
  let signupRequests = 0;
  await page.route('**/auth/v1/signup**', async (route) => {
    signupRequests += 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...session, user }) });
  });

  await page.goto('/signup');
  await page.getByLabel('Full Name').fill('New Member');
  await page.getByLabel('Work Email').fill(email);
  await page.getByLabel('Password').fill('ValidPassword123');
  await page.getByRole('button', { name: 'Create Workspace Account' }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('group', { name: 'Sidebar signed-in user' })).toContainText('New Member');
  expect(signupRequests).toBe(1);
  expect(api.users.some((row) => row.email === email && row.role === 'user')).toBeTruthy();

  await page.goto('/signup');
  await page.getByLabel('Full Name').fill('New Member');
  await page.getByLabel('Work Email').fill(email);
  await page.getByLabel('Password').fill('ValidPassword123');
  await page.getByRole('button', { name: 'Create Workspace Account' }).click();
  await expect(page.getByText(/An account already uses this email/)).toBeVisible();
  expect(signupRequests).toBe(1);
});

test('password reset confirms success and displays provider failures', async ({ page }) => {
  let failReset = false;
  await page.route('**/auth/v1/recover**', (route) => failReset
    ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Mail provider unavailable', msg: 'Mail provider unavailable' }) })
    : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: 'Password recovery' }) }));

  await page.goto('/forgot-password');
  await page.getByLabel('Email Address').fill('member@example.test');
  await page.getByRole('button', { name: 'Send Reset Link' }).click();
  await expect(page.getByRole('status')).toContainText('Reset request sent');

  failReset = true;
  await page.goto('/forgot-password');
  await page.getByLabel('Email Address').fill('member@example.test');
  await page.getByRole('button', { name: 'Send Reset Link' }).click();
  await expect(page.getByText('Mail provider unavailable', { exact: true })).toBeVisible();
});

test('manager can create and edit users, but Admin is required for role/status and deletion', async ({ page }) => {
  const api = await mockWorkspaceApi(page);
  await signInAsDemo(page, 'Sarah Smith');
  await page.goto('/users/add/single');

  await expect(page.getByLabel('Role')).toBeDisabled();
  await page.getByLabel('Full Name').fill('QA Sample Member');
  await page.getByLabel('Email Address').fill('qa.sample@example.test');
  await page.getByRole('button', { name: 'Save User' }).click();
  await expect(page.getByRole('status')).toContainText('User saved');
  await expect(page).toHaveURL(/\/users\/all\/list$/);

  const memberRow = page.getByRole('row').filter({ hasText: 'QA Sample Member' });
  await expect(memberRow).toContainText('qa.sample@example.test');
  await expect(memberRow.getByRole('button', { name: 'Edit' })).toBeEnabled();
  await expect(memberRow.getByRole('button', { name: 'Suspend' })).toBeDisabled();
  await expect(memberRow.getByRole('button', { name: 'Delete' })).toBeDisabled();

  await memberRow.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('heading', { name: 'Edit User' })).toBeVisible();
  const editForm = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Edit User' }) });
  await expect(editForm.getByLabel('Role')).toBeDisabled();
  await expect(editForm.getByLabel('Status')).toBeDisabled();
  await editForm.getByLabel('Department').selectOption('Marketing');
  await editForm.getByRole('button', { name: 'Save User' }).click();
  await expect(memberRow).toContainText('Marketing');

  await switchDemoRole(page, 'John Doe');
  await expect(memberRow.getByRole('button', { name: 'Delete' })).toBeEnabled();
  await memberRow.getByRole('button', { name: 'Delete' }).click();
  const confirmation = page.getByRole('alertdialog');
  await expect(confirmation).toContainText('Delete user?');
  await confirmation.getByRole('button', { name: 'Delete user' }).click();
  await expect(memberRow).toHaveCount(0);
  expect(api.users.find((row) => row.email === 'qa.sample@example.test')?.is_deleted).toBe(true);
  expect(api.writes.filter((write) => write.table === 'users').map((write) => write.method)).toEqual(['POST', 'PATCH', 'PATCH']);
});

test('directory write failures are shown to the manager with a recovery path', async ({ page }) => {
  await mockWorkspaceApi(page, { failNextUserCreate: true });
  await signInAsDemo(page, 'Sarah Smith');
  await page.goto('/users/add/single');
  await page.getByLabel('Full Name').fill('Failure Fixture');
  await page.getByLabel('Email Address').fill('failure.fixture@example.test');
  await page.getByRole('button', { name: 'Save User' }).click();

  await expect(page.getByText('Mocked directory write failure', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save User' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
});

test('product create failures are announced as errors, not success status', async ({ page }) => {
  const api = await mockWorkspaceApi(page, { failNextProductCreate: true });
  await signInAsDemo(page, 'Sarah Smith');
  await page.goto('/products/add');
  await page.getByLabel('Product Name').fill('Failure Fixture Product');
  await page.getByLabel('SKU').fill('FAIL-001');
  await page.getByLabel('Price (₹)').fill('25.00');
  await page.getByRole('button', { name: 'Save Product' }).click();

  const errorAlert = page.getByRole('alert').filter({ hasText: 'Mocked catalog write failure' });
  await expect(errorAlert).toBeVisible();
  await expect(page.locator('p[role="status"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save Product' })).toBeEnabled();
  expect(api.products).toHaveLength(0);
});

test('user activity read failures are announced and recover through retry', async ({ page }) => {
  const api = await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');
  api.failNextAuditLogRead = true;
  await page.goto('/users/all/activity');

  const alert = page.getByRole('alert').filter({ hasText: 'Mocked audit log read failure' });
  await expect(alert).toBeVisible();
  const retry = alert.getByRole('button', { name: 'Retry' });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(alert).toHaveCount(0);
});

test('dashboard data failures are announced and recover through retry', async ({ page }) => {
  await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');

  let failOrdersRead = true;
  await page.route('**/rest/v1/orders**', async (route) => {
    if (failOrdersRead) {
      failOrdersRead = false;
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Mocked dashboard order read failure' }) });
      return;
    }
    await route.fallback();
  });
  await page.goto('/');

  const alert = page.getByRole('alert').filter({ hasText: 'Mocked dashboard order read failure' });
  await expect(alert).toBeVisible();
  await alert.getByRole('button', { name: 'Retry' }).click();
  await expect(alert).toHaveCount(0);
});

test('read-only user and manager product permissions match the role policy', async ({ page }) => {
  const api = await mockWorkspaceApi(page, {
    products: [{ id: 'product-demo-1', name: 'Demo Widget', sku: 'DEMO-001', price: 25, stock_quantity: 6, category_id: null, status: 'active', description: '' }],
  });
  await signInAsDemo(page, 'Mohd Sadaf');
  await page.goto('/users/all/permissions');
  await expect(page.getByRole('combobox', { name: /Role for/ }).first()).toBeDisabled();

  await page.goto('/products/all/catalog');
  let productRow = page.getByRole('row').filter({ hasText: 'Demo Widget' });
  await expect(productRow.getByRole('button', { name: 'Edit' })).toBeDisabled();
  await expect(productRow.getByRole('button', { name: 'Delete' })).toBeDisabled();
  await expect(productRow.getByRole('button', { name: 'Increase Demo Widget stock' })).toBeDisabled();

  await switchDemoRole(page, 'Sarah Smith');
  productRow = page.getByRole('row').filter({ hasText: 'Demo Widget' });
  await expect(productRow.getByRole('button', { name: 'Edit' })).toBeEnabled();
  await expect(productRow.getByRole('button', { name: 'Delete' })).toBeDisabled();
  const increaseStock = productRow.getByRole('button', { name: 'Increase Demo Widget stock' });
  await increaseStock.click();
  await expect(productRow).toContainText('7');
  expect(api.products[0].stock_quantity).toBe(7);

  await switchDemoRole(page, 'John Doe');
  await expect(productRow.getByRole('button', { name: 'Delete' })).toBeEnabled();
  expect(api.writes.some((write) => write.table === 'products' && write.method === 'PATCH')).toBeTruthy();
});

test('shared navigation controls expose labeled search and dismiss popovers accessibly', async ({ page }) => {
  await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');

  const quickSearch = page.getByRole('button', { name: 'Quick search' });
  await quickSearch.click();
  const searchInput = page.getByRole('textbox', { name: 'Search workspace, records, and actions' });
  await expect(searchInput).toBeFocused();
  await searchInput.fill('Kanban');
  await expect(page.getByRole('listbox', { name: 'Spotlight search results' })).toBeVisible();
  await expect(searchInput).toHaveAttribute('aria-activedescendant', /spotlight-option-/);
  await page.keyboard.press('Escape');
  await expect(quickSearch).toBeFocused();

  const languageTrigger = page.getByRole('button', { name: 'Change language' });
  await languageTrigger.click();
  await expect(page.getByRole('dialog', { name: 'Workspace Language & Region' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(languageTrigger).toBeFocused();
});

test('sidebar section labels maintain readable contrast in light and dark themes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');

  const sectionHeading = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('heading', { name: 'OVERVIEW' });
  const getContrastRatio = () => sectionHeading.evaluate((element) => {
    const channels = (color) => color.match(/[\d.]+/g).map(Number);
    const foreground = channels(window.getComputedStyle(element).color);
    const background = channels(window.getComputedStyle(element.closest('aside')).backgroundColor);
    const alpha = foreground[3] ?? 1;
    const composite = foreground.slice(0, 3).map((channel, index) => channel * alpha + background[index] * (1 - alpha));
    const luminance = (rgb) => {
      const linear = rgb.map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
    };
    const values = [luminance(composite), luminance(background)];
    return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
  });

  await expect.poll(getContrastRatio).toBeGreaterThanOrEqual(4.5);
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(page.getByRole('button', { name: 'Switch to light theme' })).toBeVisible();
  await expect.poll(getContrastRatio).toBeGreaterThanOrEqual(4.5);
});

test('directory and catalog filter controls have explicit accessible names', async ({ page }) => {
  await mockWorkspaceApi(page, {
    products: [{ id: 'product-demo-1', name: 'Demo Widget', sku: 'DEMO-001', price: 25, stock_quantity: 6, category_id: null, status: 'active', description: '' }],
  });
  await signInAsDemo(page, 'John Doe');

  await page.goto('/users/all/list');
  const userTable = page.getByRole('table', { name: 'Workspace user directory' });
  await expect(userTable).toBeVisible();
  await expect(userTable.getByRole('columnheader')).toHaveCount(6);

  await page.goto('/products/all/catalog');
  await expect(page.getByRole('textbox', { name: 'Search products' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Filter products by category' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Filter products by stock level' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Sort products' })).toBeVisible();
  const productTable = page.getByRole('table', { name: 'Product inventory' });
  await expect(productTable).toBeVisible();
  await expect(productTable.getByRole('columnheader')).toHaveCount(7);

  await page.goto('/products/inventory/stock');
  await expect(page.getByRole('textbox', { name: 'Search inventory' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Filter inventory by category' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Filter inventory by stock level' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Sort inventory' })).toBeVisible();

  await page.goto('/users/active/online');
  await expect(page.getByRole('textbox', { name: 'Search active users' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Filter active users by role' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Filter active users by department' })).toBeVisible();

  await page.goto('/users/all/activity');
  await expect(page.getByRole('textbox', { name: 'Search user activity' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Filter activity by time' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Filter activity by type' }).first()).toBeVisible();
});

test('calendar filters and recurring event controls expose accessible names', async ({ page }) => {
  await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');

  await page.goto('/calendar');
  const calendarDay = page.getByRole('button', { name: /, no events/ }).first();
  await expect(calendarDay).toHaveAttribute('aria-label', /\w+, \d{1,2} \w+ \d{4}, no events/);
  await calendarDay.click();
  await expect(calendarDay).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/calendar/events/upcoming');
  await expect(page.getByRole('textbox', { name: 'Search calendar events' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Filter calendar events by type' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Filter calendar events by time' })).toBeVisible();

  await page.goto('/calendar/add');
  const eventTitle = page.getByRole('textbox', { name: 'Event Title *' });
  await expect(eventTitle).toHaveCount(1);
  await expect(eventTitle).toBeVisible();
  await page.getByRole('checkbox', { name: 'Repeat this event' }).check();
  await expect(page.getByRole('combobox', { name: 'Repeat frequency' })).toBeVisible();
});

test('category forms associate labels, validation, and modal names accessibly', async ({ page }) => {
  const api = await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');

  await page.goto('/products/categories/add');
  const categoryName = page.getByRole('textbox', { name: 'Category Name *' });
  await expect(categoryName).toBeVisible();
  await page.getByRole('button', { name: 'Create Category' }).click();
  await expect(categoryName).toBeFocused();
  await expect(categoryName).toHaveAttribute('aria-invalid', 'true');
  const nameErrorId = await categoryName.getAttribute('aria-describedby');
  await expect(page.locator(`#${nameErrorId}`)).toHaveText('Category name is required.');
  await expect(page.locator(`#${nameErrorId}`)).toHaveAttribute('role', 'alert');
  expect(api.writes.some((write) => write.table === 'categories')).toBeFalsy();

  await page.goto('/products/categories/manage');
  const openCategoryButton = page.getByRole('button', { name: 'Add Category' });
  await openCategoryButton.click();
  const dialog = page.getByRole('dialog', { name: 'Create New Category' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Category Name *' })).toBeFocused();
  await expect(dialog.getByRole('textbox', { name: 'Description (Optional)' })).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: 'Status' })).toBeVisible();
  const closeCategoryButton = dialog.getByRole('button', { name: 'Close category form' });
  await expect(closeCategoryButton).toBeVisible();
  await closeCategoryButton.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Save Category' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(openCategoryButton).toBeFocused();
});

test('stock alert restock dialog labels its input and restores keyboard focus on close', async ({ page }) => {
  await mockWorkspaceApi(page, {
    products: [{ id: 'low-stock-widget', name: 'Low Stock Widget', sku: 'LOW-001', price: 25, stock_quantity: 2, min_stock_level: 10, category_id: null, status: 'active', description: '' }],
  });
  await signInAsDemo(page, 'John Doe');
  await page.goto('/products/inventory/alerts');

  const openButton = page.getByRole('button', { name: 'Quick Restock' });
  await openButton.click();
  const dialog = page.getByRole('dialog', { name: 'Restock Item' });
  const quantity = dialog.getByRole('spinbutton', { name: 'Units to Add' });
  await expect(dialog).toBeVisible();
  await expect(quantity).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(openButton).toBeFocused();
});

test('product edit modal supports dialog naming and keyboard focus return', async ({ page }) => {
  await mockWorkspaceApi(page, {
    products: [{ id: 'editable-widget', name: 'Editable Widget', sku: 'EDIT-001', price: 25, stock_quantity: 6, min_stock_level: 10, category_id: null, status: 'active', description: '' }],
  });
  await signInAsDemo(page, 'Sarah Smith');
  await page.goto('/products/all/catalog');

  const productRow = page.getByRole('row').filter({ hasText: 'Editable Widget' });
  const editTrigger = productRow.getByRole('button', { name: 'Edit', exact: true });
  await editTrigger.click();
  const dialog = page.getByRole('dialog', { name: 'Edit Product' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Product Name' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(editTrigger).toBeFocused();
});

test('create order modal supports dialog naming, keyboard dismissal, and focus return', async ({ page }) => {
  await mockWorkspaceApi(page, {
    products: [{ id: 'order-widget', name: 'Order Widget', sku: 'ORD-001', price: 25, stock_quantity: 6, min_stock_level: 2, category_id: null, status: 'active', description: '' }],
  });
  await signInAsDemo(page, 'Sarah Smith');
  await page.goto('/reports/sales/daily');

  const openButton = page.getByRole('button', { name: 'Create Order', exact: true });
  await openButton.click();
  const dialog = page.getByRole('dialog', { name: 'Create Order' });
  const customerName = dialog.getByRole('textbox', { name: 'Customer Name *' });
  await expect(dialog).toBeVisible();
  await expect(customerName).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(openButton).toBeFocused();
});

test('invoice modal contains keyboard focus and returns focus to its trigger', async ({ page }) => {
  await mockWorkspaceApi(page);
  await page.route('**/rest/v1/orders**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify([{
      id: 'invoice-order-1', order_number: 'ORD-1001', customer_name: 'Invoice Customer', customer_email: 'invoice@example.test',
      product_name: 'Invoice Widget', sku: 'INV-001', quantity: 2, unit_price: 25, total_amount: 50,
      status: 'pending', created_at: '2026-01-15T10:00:00.000Z',
    }]),
  }));
  await signInAsDemo(page, 'Sarah Smith');
  await page.goto('/reports/sales/daily');

  const invoiceTrigger = page.getByRole('button', { name: 'Invoice' }).first();
  await expect(invoiceTrigger).toBeVisible();
  await invoiceTrigger.click();
  const dialog = page.getByRole('dialog', { name: 'Invoice ORD-1001' });
  const lineItemsTable = dialog.getByRole('table', { name: 'Invoice line items' });
  await expect(lineItemsTable.getByRole('columnheader')).toHaveCount(4);
  const closeButton = dialog.getByRole('button', { name: 'Close' });
  const inclusiveTaxButton = dialog.getByRole('button', { name: 'Inclusive 18% GST' });
  const printButton = dialog.getByRole('button', { name: 'Download / Print Invoice' });
  await expect(dialog).toBeVisible();
  await expect(closeButton).toBeFocused();
  await inclusiveTaxButton.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(printButton).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(invoiceTrigger).toBeFocused();
});

test('workspace customizer dialog traps focus, closes with Escape, and restores focus', async ({ page }) => {
  await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');

  const trigger = page.getByRole('button', { name: 'Workspace Customizer' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Workspace Customizer' });
  const closeButton = dialog.getByRole('button', { name: 'Close customizer' });
  const doneButton = dialog.getByRole('button', { name: 'Done' });

  await expect(dialog).toBeVisible();
  await expect(closeButton).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(doneButton).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('delete order confirmation is keyboard accessible and restores focus on cancel', async ({ page }) => {
  await mockWorkspaceApi(page);
  await page.route('**/rest/v1/orders**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify([{
      id: 'delete-order-1', order_number: 'ORD-2001', customer_name: 'Delete Customer', customer_email: 'delete@example.test',
      product_name: 'Delete Widget', sku: 'DEL-001', quantity: 1, unit_price: 40, total_amount: 40,
      status: 'pending', created_at: '2026-01-15T10:00:00.000Z',
    }]),
  }));
  await signInAsDemo(page, 'John Doe');
  await page.goto('/reports/sales/daily');

  const deleteTrigger = page.getByRole('button', { name: 'Delete order ORD-2001' });
  await expect(deleteTrigger).toBeVisible();
  const ordersTable = page.getByRole('table', { name: 'Sales orders ledger' });
  await expect(ordersTable.getByRole('columnheader')).toHaveCount(7);
  await deleteTrigger.click();
  const dialog = page.getByRole('alertdialog', { name: 'Delete order?' });
  const cancelButton = dialog.getByRole('button', { name: 'Cancel' });
  await expect(dialog).toBeVisible();
  await expect(cancelButton).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(deleteTrigger).toBeFocused();
});

test('message reader traps focus and restores it to the View action', async ({ page }) => {
  await mockWorkspaceApi(page);
  await page.route('**/rest/v1/notifications**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify([{
      id: 'reader-message-1', user_id: null, title: 'Keyboard access update', message: 'The inbox message reader is ready.',
      type: 'general', is_read: false, created_at: '2026-01-15T10:00:00.000Z',
    }]),
  }));
  await signInAsDemo(page, 'John Doe');
  await page.goto('/messages/inbox');

  const viewTrigger = page.getByRole('button', { name: 'View message Keyboard access update' });
  await expect(viewTrigger).toBeVisible();
  await viewTrigger.click();
  const dialog = page.getByRole('dialog', { name: 'Keyboard access update' });
  const closeButton = dialog.getByRole('button', { name: 'Close reader' });
  const deleteButton = dialog.getByRole('button', { name: 'Delete' });
  await expect(dialog).toBeVisible();
  await expect(closeButton).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(deleteButton).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(viewTrigger).toBeFocused();
});

test('workspace customizer traps focus and restores it to its trigger', async ({ page }) => {
  await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');

  const openButton = page.getByRole('button', { name: 'Workspace Customizer' });
  await openButton.click();
  const dialog = page.getByRole('dialog', { name: 'Workspace Customizer' });
  const closeButton = dialog.getByRole('button', { name: 'Close customizer' });
  const printButton = dialog.getByRole('button', { name: 'Print Current Page' });
  const doneButton = dialog.getByRole('button', { name: 'Done' });
  await expect(dialog).toBeVisible();
  await expect(closeButton).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(doneButton).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(closeButton).toBeFocused();
  await expect(printButton).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(openButton).toBeFocused();
});

test('manager cannot assign elevated roles through invitations, bulk import, or profile settings', async ({ page }) => {
  const api = await mockWorkspaceApi(page);
  await signInAsDemo(page, 'Sarah Smith');

  await page.goto('/users/add/invite');
  const inviteRole = page.getByRole('combobox', { name: 'Role for invitation 1' });
  await expect(inviteRole).toBeDisabled();
  await expect(inviteRole.getByRole('option', { name: 'Admin' })).toHaveCount(0);
  await page.getByPlaceholder('user@example.com').fill('manager.invite@example.test');
  await page.getByRole('button', { name: 'Send Invitations' }).click();
  await expect(page.getByRole('status')).toContainText('Invited and provisioned 1 user');
  expect(api.users.find((user) => user.email === 'manager.invite@example.test')?.role).toBe('user');

  await page.goto('/users/add/bulk');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'role-escalation.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Name,Email,Department,Role,Status\nCSV Member,csv.member@example.test,Sales,admin,active\n'),
  });
  const bulkRow = page.getByRole('row').filter({ hasText: 'csv.member@example.test' });
  await expect(bulkRow).toContainText('user');
  await page.getByRole('button', { name: 'Confirm Bulk Import' }).click();
  await expect(page.getByRole('status')).toContainText('Successfully imported 1 user');
  expect(api.users.find((user) => user.email === 'csv.member@example.test')?.role).toBe('user');

  await page.goto('/settings');
  await expect(page.getByRole('combobox', { name: 'Role' })).toBeDisabled();
  await expect(page.getByRole('combobox', { name: 'Status' })).toBeDisabled();
});

test('bulk user import keeps only uncreated rows ready after a partial failure', async ({ page }) => {
  const api = await mockWorkspaceApi(page, { failUserCreateAfter: 1 });
  await signInAsDemo(page, 'John Doe');
  await page.goto('/users/add/bulk');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'partial-users.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Name,Email,Department,Role,Status\nFirst Member,first.member@example.test,Sales,user,active\nSecond Member,second.member@example.test,Sales,user,active\nThird Member,third.member@example.test,Sales,user,active\n'),
  });

  await page.getByRole('button', { name: 'Confirm Bulk Import' }).click();
  const partialImportAlert = page.getByRole('alert').filter({ hasText: 'Imported 1 of 3 users. 2 remaining row(s) are ready to retry.' });
  await expect(partialImportAlert).toBeVisible();
  await expect(page.getByText('Ready to Import (2 Users)')).toBeVisible();
  expect(api.users.some((user) => user.email === 'first.member@example.test')).toBe(true);
  expect(api.users.some((user) => user.email === 'second.member@example.test')).toBe(false);

  await page.getByRole('button', { name: 'Confirm Bulk Import' }).click();
  await expect(page.getByRole('status')).toContainText('Successfully imported 2 users');
  expect(api.users.filter((user) => /^(first|second|third)\.member@example\.test$/.test(user.email))).toHaveLength(3);
  expect(api.writes.filter((write) => write.table === 'users' && write.method === 'POST')).toHaveLength(4);
});

test('bulk user import keeps skipped-row warnings visible after valid rows save', async ({ page }) => {
  const api = await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');
  await page.goto('/users/add/bulk');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'mixed-validity-users.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Name,Email,Department,Role,Status\nReady Member,ready.member@example.test,Sales,user,active\nMissing Email,not-an-email,Sales,user,active\n'),
  });

  const warning = page.getByRole('status').filter({ hasText: '1 row(s) were skipped because their email is missing, invalid, or duplicated.' });
  await expect(warning).toBeVisible();
  await page.getByRole('button', { name: 'Confirm Bulk Import' }).click();

  await expect(page.getByRole('status').filter({ hasText: 'Successfully imported 1 user into Supabase.' })).toBeVisible();
  await expect(warning).toBeVisible();
  expect(api.users.filter((user) => user.email === 'ready.member@example.test')).toHaveLength(1);
  expect(api.users.some((user) => user.email === 'not-an-email')).toBe(false);
});

test('bulk user import maps reordered headers and preserves quoted commas and newlines', async ({ page }) => {
  const api = await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');
  await page.goto('/users/add/bulk');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'reordered-columns.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('\uFEFFStatus,Email,Name,Role,Department\r\nactive,quoted.member@example.test,"Mehta, Aarav\r\nII",user,Sales\r\n'),
  });

  const previewRow = page.getByRole('row').filter({ hasText: 'quoted.member@example.test' });
  await expect(previewRow).toContainText('Mehta, Aarav');
  await expect(previewRow).toContainText('II');
  await page.getByRole('button', { name: 'Confirm Bulk Import' }).click();
  await expect(page.getByRole('status')).toContainText('Successfully imported 1 user');

  const created = api.users.find((user) => user.email === 'quoted.member@example.test');
  expect(created?.full_name).toBe('Mehta, Aarav\r\nII');
  expect(created?.department).toBe('Sales');
});

test('bulk user import reports an unfinished quoted CSV value clearly', async ({ page }) => {
  await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');
  await page.goto('/users/add/bulk');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'malformed-users.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Name,Email,Department\n"Broken Name,broken@example.test,Sales\n'),
  });

  await expect(page.getByRole('alert').filter({ hasText: 'unfinished quoted value' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm Bulk Import' })).toHaveCount(0);

  await page.locator('input[type="file"]').setInputFiles({
    name: 'corrected-users.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Name,Email,Department,Role,Status\nCorrected User,corrected@example.test,Sales,user,active\n'),
  });
  await expect(page.getByText('Ready to Import (1 Users)')).toBeVisible();
});

test('bulk user import reports missing required headers before preview', async ({ page }) => {
  await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');
  await page.goto('/users/add/bulk');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'missing-columns.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Name,Email\nSample User,sample@example.test\n'),
  });

  await expect(page.getByRole('alert').filter({ hasText: 'CSV is missing required column(s): Department, Role, Status' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm Bulk Import' })).toHaveCount(0);
});

test('bulk user import skips duplicate emails case-insensitively before saving', async ({ page }) => {
  const api = await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');
  await page.goto('/users/add/bulk');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'duplicate-users.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Name,Email,Department,Role,Status\nFirst Member,dupe@example.test,Sales,user,active\nSecond Member,DUPE@example.test,Support,user,active\nUnique Member,unique@example.test,Sales,user,active\n'),
  });

  const warning = page.getByRole('status').filter({ hasText: '1 row(s) were skipped because their email is missing, invalid, or duplicated.' });
  await expect(warning).toBeVisible();
  await expect(page.getByText('Ready to Import (2 Users)')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm Bulk Import' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Successfully imported 2 users' })).toBeVisible();
  expect(api.users.filter((user) => user.email.toLowerCase() === 'dupe@example.test')).toHaveLength(1);
});

test('bulk user import skips emails that already exist in the workspace directory', async ({ page }) => {
  const api = await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');
  await page.goto('/users/add/bulk');
  await expect(page.getByRole('heading', { name: 'Bulk Import Users' })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'existing-user.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Name,Email,Department,Role,Status\nDuplicate User,manager@example.com,Sales,user,active\nFresh User,fresh@example.test,Sales,user,active\n'),
  });

  await expect(page.getByRole('status').filter({ hasText: '1 row(s) were skipped because their email is missing, invalid, or duplicated.' })).toBeVisible();
  await expect(page.getByText('Ready to Import (1 Users)')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm Bulk Import' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Successfully imported 1 user' })).toBeVisible();
  expect(api.users.filter((user) => user.email.toLowerCase() === 'manager@example.com')).toHaveLength(1);
});

test('category create failures show a toast and leave the form retryable', async ({ page }) => {
  await mockWorkspaceApi(page, { failNextCategoryCreate: true });
  await signInAsDemo(page, 'John Doe');
  await page.goto('/products/categories/manage');
  await page.getByRole('button', { name: 'Add Category' }).click();
  await page.getByLabel('Category Name *').fill('QA Category');
  await page.getByRole('button', { name: 'Save Category' }).click();

  await expect(page.getByText('Category save failed')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Create New Category' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save Category' })).toBeEnabled();

  await page.getByRole('button', { name: 'Save Category' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('row').filter({ hasText: 'QA Category' })).toBeVisible();
});

test('category edit and delete failures preserve the category and allow retry', async ({ page }) => {
  const api = await mockWorkspaceApi(page, {
    categories: [{ id: 'category-demo', name: 'Existing Category', description: '', status: 'active' }],
    failNextCategoryUpdate: true,
    failNextCategoryDelete: true,
  });
  await signInAsDemo(page, 'John Doe');
  await page.goto('/products/categories/manage');
  const row = page.getByRole('row').filter({ hasText: 'Existing Category' });
  await row.getByRole('button', { name: 'Rename' }).click();
  await page.getByLabel('Category Name *').fill('Renamed Category');
  await page.getByRole('button', { name: 'Save Category' }).click();
  await expect(page.getByText('Category save failed')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Edit Category' })).toBeVisible();
  await page.getByRole('button', { name: 'Save Category' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const renamedRow = page.getByRole('row').filter({ hasText: 'Renamed Category' });
  await expect(renamedRow).toBeVisible();

  await renamedRow.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete category' }).click();
  await expect(page.getByText('Category deletion failed')).toBeVisible();
  await expect(renamedRow).toBeVisible();
  expect(api.categories.some((category) => category.name === 'Renamed Category')).toBe(true);
});

test('sidebar announces unread count failures without repeating the toast on polling', async ({ page }) => {
  await mockWorkspaceApi(page, { failNextUnreadCount: true });
  await signInAsDemo(page, 'John Doe');
  await expect(page.getByText('Unread count unavailable')).toBeVisible();
  await expect(page.getByText('Mocked unread count failure')).toBeVisible();
  await page.waitForTimeout(1200);
  await expect(page.getByText('Unread count unavailable')).toHaveCount(1);
});
