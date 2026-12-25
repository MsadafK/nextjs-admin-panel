import { expect, test } from '@playwright/test';
import { mockWorkspaceApi, signInAsDemo } from './helpers/mockSupabase';

const messageFixture = (overrides = {}) => ({
  id: 'message-e2e-1',
  user_id: null,
  title: 'Quarterly service update',
  message: 'The workspace service update is ready for review.',
  type: 'general',
  is_read: false,
  is_archived: false,
  is_starred: false,
  created_at: '2026-01-15T10:00:00.000Z',
  ...overrides,
});

test('inbox supports read and archive transitions with persisted mock state', async ({ page }) => {
  const api = await mockWorkspaceApi(page, { notifications: [messageFixture()] });
  await signInAsDemo(page, 'John Doe');
  await page.goto('/messages/inbox');

  const messageRow = page.getByRole('row').filter({ hasText: 'Quarterly service update' });
  await expect(messageRow).toContainText('Unread');
  await messageRow.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(messageRow).toContainText('Read');
  expect(api.notifications[0].is_read).toBe(true);

  await messageRow.getByRole('button', { name: 'View message Quarterly service update' }).click();
  const reader = page.getByRole('dialog', { name: 'Quarterly service update' });
  await expect(reader).toBeVisible();
  await reader.getByRole('button', { name: 'Archive' }).click();
  await expect(reader).toContainText('Unarchive');
  expect(api.notifications[0].is_archived).toBe(true);
  await reader.getByRole('button', { name: 'Close reader' }).click();

  await page.goto('/messages/archived');
  await expect(page.getByRole('row').filter({ hasText: 'Quarterly service update' })).toBeVisible();
  expect(api.writes.filter((write) => write.table === 'notifications' && write.method === 'PATCH')).toHaveLength(2);
});

test('sidebar unread badge refreshes after a message is marked read', async ({ page }) => {
  await mockWorkspaceApi(page, { notifications: [messageFixture()] });
  await signInAsDemo(page, 'John Doe');
  await page.goto('/messages/inbox');

  const unreadBadge = page.getByLabel('1 unread messages');
  await expect(unreadBadge).toBeVisible();
  await page.getByRole('row').filter({ hasText: 'Quarterly service update' }).getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.getByLabel('1 unread messages')).toHaveCount(0);
});

test('sidebar unread badge refreshes after a message is archived', async ({ page }) => {
  await mockWorkspaceApi(page, { notifications: [messageFixture()] });
  await signInAsDemo(page, 'John Doe');
  await page.goto('/messages/inbox');
  await expect(page.getByLabel('1 unread messages')).toBeVisible();

  await page.getByRole('button', { name: 'View message Quarterly service update' }).click();
  const reader = page.getByRole('dialog', { name: 'Quarterly service update' });
  await reader.getByRole('button', { name: 'Archive' }).click();

  await expect(reader).toContainText('Unarchive');
  await expect(page.getByLabel('1 unread messages')).toHaveCount(0);
});

test('inbox delete removes the notification from the isolated Supabase fixture', async ({ page }) => {
  const api = await mockWorkspaceApi(page, { notifications: [messageFixture()] });
  await signInAsDemo(page, 'John Doe');
  await page.goto('/messages/inbox');

  const messageRow = page.getByRole('row').filter({ hasText: 'Quarterly service update' });
  await expect(messageRow).toBeVisible();
  await messageRow.getByRole('button', { name: 'Delete' }).click();

  await expect(messageRow).toHaveCount(0);
  expect(api.notifications).toHaveLength(0);
  expect(api.writes.some((write) => write.table === 'notifications' && write.method === 'DELETE')).toBeTruthy();
});

test('failed read update restores the unread row and shows retryable feedback', async ({ page }) => {
  const api = await mockWorkspaceApi(page, {
    notifications: [messageFixture()],
    failNextNotificationUpdate: true,
  });
  await signInAsDemo(page, 'John Doe');
  await page.goto('/messages/inbox');

  const messageRow = page.getByRole('row').filter({ hasText: 'Quarterly service update' });
  await messageRow.getByRole('button', { name: 'Read', exact: true }).click();

  await expect(page.locator('p[role="alert"]')).toContainText('Mocked notification update failure');
  await expect(messageRow).toContainText('Unread');
  expect(api.notifications[0].is_read).toBe(false);
});

test('failed archive update keeps the reader open and leaves the message unarchived', async ({ page }) => {
  const api = await mockWorkspaceApi(page, {
    notifications: [messageFixture()],
    failNextNotificationUpdate: true,
  });
  await signInAsDemo(page, 'John Doe');
  await page.goto('/messages/inbox');
  await page.getByRole('button', { name: 'View message Quarterly service update' }).click();
  const reader = page.getByRole('dialog', { name: 'Quarterly service update' });
  await reader.getByRole('button', { name: 'Archive' }).click();
  await expect(page.locator('p[role="alert"]')).toContainText('Mocked notification update failure');
  await expect(reader).toBeVisible();
  expect(api.notifications[0].is_archived).toBe(false);

  await reader.getByRole('button', { name: 'Archive' }).click();
  await expect(reader).toContainText('Unarchive');
  expect(api.notifications[0].is_archived).toBe(true);
});

test('unconfirmed remote deletion explains that the message was only hidden locally', async ({ page }) => {
  const api = await mockWorkspaceApi(page, {
    notifications: [messageFixture()],
    failNextNotificationDelete: true,
    failNextNotificationUpdate: true,
  });
  await signInAsDemo(page, 'John Doe');
  await page.goto('/messages/inbox');

  const messageRow = page.getByRole('row').filter({ hasText: 'Quarterly service update' });
  await messageRow.getByRole('button', { name: 'Delete' }).click();

  await expect(messageRow).toHaveCount(0);
  await expect(page.locator('p[role="alert"]')).toContainText('hidden in this browser, but remote deletion could not be confirmed');
  expect(api.notifications).toHaveLength(1);
  expect(api.writes.some((write) => write.table === 'notifications' && write.method === 'DELETE')).toBeTruthy();
  expect(api.writes.some((write) => write.table === 'notifications' && write.method === 'PATCH')).toBeTruthy();
});
