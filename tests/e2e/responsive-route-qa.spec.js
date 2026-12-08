import { readdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { mockWorkspaceApi, signInAsDemo } from './helpers/mockSupabase';

const appDirectory = path.resolve(process.cwd(), 'app');
const viewportWidths = [320, 768, 1024, 1440];

function collectPageFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return collectPageFiles(fullPath);
    return /^page\.(js|jsx|ts|tsx)$/.test(entry.name) ? [fullPath] : [];
  });
}

function routeFromPageFile(filePath) {
  const segments = path.relative(appDirectory, filePath).split(path.sep).slice(0, -1)
    .filter((segment) => !segment.startsWith('(') && !segment.startsWith('@'));
  return segments.length ? `/${segments.join('/')}` : '/';
}

const staticRoutes = [...new Set(collectPageFiles(appDirectory).map(routeFromPageFile))]
  .filter((route) => !route.split('/').some((segment) => segment.startsWith('[') && segment.endsWith(']')))
  .sort();

test('static routes have no document-level horizontal overflow at supported widths', async ({ page }) => {
  test.setTimeout(20 * 60 * 1000);
  await mockWorkspaceApi(page);
  await signInAsDemo(page, 'John Doe');

  for (const route of staticRoutes) {
    await page.goto(route, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForTimeout(80);

    for (const width of viewportWidths) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(40);
      const dimensions = await page.evaluate(() => ({
        viewport: window.innerWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
      }));
      expect(Math.max(dimensions.document, dimensions.body), `${route} overflows horizontally at ${width}px`).toBeLessThanOrEqual(dimensions.viewport);
    }
  }
});
