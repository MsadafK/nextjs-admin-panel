import { expect, test } from '@playwright/test';
import { mockWorkspaceApi, signInAsDemo } from './helpers/mockSupabase';

const sampleEmails = [
  'aarav.mehta@example.test', 'priya.nair@example.test', 'kabir.shah@example.test',
  'anaya.rao@example.test', 'ishaan.das@example.test',
];

test('admin imports a validated user batch and can undo the complete batch', async ({ page }) => {
  const api = await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');
  await page.goto('/reports/import/data');
  await page.getByRole('button', { name: 'Users Directory' }).click();
  await page.getByRole('button', { name: 'Load Instant Sample Batch (Demo)' }).click();
  const auditWritesBeforeImport = api.writes.filter((write) => write.table === 'audit_logs' && write.method === 'POST').length;
  await page.getByRole('button', { name: 'Import 5 Valid Rows to Supabase' }).click();

  await expect(page.getByText('5 rows imported', { exact: true })).toBeVisible();
  const importedUsers = api.users.filter((user) => sampleEmails.includes(user.email));
  expect(importedUsers).toHaveLength(5);
  expect(api.writes.filter((write) => write.table === 'users' && write.method === 'POST')).toHaveLength(5);
  expect(api.writes.filter((write) => write.table === 'audit_logs' && write.method === 'POST').length).toBeGreaterThan(auditWritesBeforeImport);

  const history = await page.evaluate(() => JSON.parse(localStorage.getItem('adminpro_import_history') || '[]'));
  expect(history[0]).toMatchObject({ dataset: 'users', datasetLabel: 'Users Directory', rowCount: 5, operator: 'John Doe', auditSynced: true });

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Import batch undone')).toBeVisible();
  expect(api.users.filter((user) => sampleEmails.includes(user.email)).every((user) => user.is_deleted === true)).toBe(true);
  const undoneHistory = await page.evaluate(() => JSON.parse(localStorage.getItem('adminpro_import_history') || '[]'));
  expect(undoneHistory[0].undoneAt).toBeTruthy();
});

test('failed batch creation shows an error and leaves no imported user or audit record', async ({ page }) => {
  const api = await mockWorkspaceApi(page, { failNextUserCreate: true });
  await signInAsDemo(page, 'Sarah Smith');
  await page.goto('/reports/import/data');
  await page.getByRole('button', { name: 'Users Directory' }).click();
  await page.getByRole('button', { name: 'Load Instant Sample Batch (Demo)' }).click();
  const auditWritesBeforeImport = api.writes.filter((write) => write.table === 'audit_logs' && write.method === 'POST').length;
  await page.getByRole('button', { name: 'Import 5 Valid Rows to Supabase' }).click();

  await expect(page.locator('p[role="alert"]')).toContainText('Mocked directory write failure');
  expect(api.users.some((user) => sampleEmails.includes(user.email))).toBe(false);
  expect(api.writes.filter((write) => write.table === 'audit_logs' && write.method === 'POST').length).toBe(auditWritesBeforeImport);
  await expect(page.getByRole('button', { name: 'Import 5 Valid Rows to Supabase' })).toBeEnabled();
});
