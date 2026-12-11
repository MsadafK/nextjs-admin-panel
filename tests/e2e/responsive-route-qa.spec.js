import { readdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { mockWorkspaceApi, signInAsDemo } from './helpers/mockSupabase';

const appDirectory = path.resolve(process.cwd(), 'app');
const viewportWidths = [320, 768, 1024, 1440];
const routeBatchSize = 3;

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
const requestedRoutes = process.env.RESPONSIVE_ROUTE_FILTER
  ?.split(',')
  .map((route) => route.trim())
  .filter(Boolean);
const routesToCheck = requestedRoutes?.length
  ? staticRoutes.filter((route) => requestedRoutes.includes(route))
  : staticRoutes;

const routesByPillar = routesToCheck.reduce((groups, route) => {
  const pillar = route.split('/')[1] || 'overview';
  groups[pillar] = [...(groups[pillar] || []), route];
  return groups;
}, {});

for (const [pillar, routes] of Object.entries(routesByPillar)) {
  const batches = Array.from({ length: Math.ceil(routes.length / routeBatchSize) }, (_, index) =>
    routes.slice(index * routeBatchSize, (index + 1) * routeBatchSize));

  batches.forEach((routeBatch, batchIndex) => {
    test(`responsive routes: ${pillar} ${batchIndex + 1}/${batches.length} (${routeBatch.length} routes)`, async ({ page }) => {
      test.setTimeout(2 * 60 * 1000);
      await mockWorkspaceApi(page);
      await signInAsDemo(page, 'John Doe');

      for (const route of routeBatch) {
        await test.step(`check ${route}`, async () => {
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
        });
      }
    });
  });
}
