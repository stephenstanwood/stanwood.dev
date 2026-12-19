/** WCAG A/AA axe scan of every app route at phone width. */
import { chromium } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { loadEnv } from 'vite';
import { installFixturePages, mockPrivateState } from './qa-app-fixtures.mjs';
import { addMoneySession, blockPosts, flagValue, HIDE_DEV_TOOLBAR, routePath, waitForIslands } from './lib/qa-browser.mjs';

const origin = process.env.QA_ORIGIN || 'http://127.0.0.1:4325';
const routes = flagValue('--routes', '/,swim,tldr,nearest-coffee,green-light,museum-label,redesign-rolodex,which-model,radar,ship-clock,wtwtw,mlb-gamerank,driverless,campbell,pixel-tide,pixel-aquarium,show-swipe,shop,tv,familyroom,money,qa-app-li,qa-app-lg,li-login,money-login,lg/login').split(',');
const output = flagValue('--output', 'docs/nicer/apps/evidence/accessibility');
await mkdir(output, { recursive: true });

const cleanup = await installFixturePages();
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 375, height: 900 }, reducedMotion: 'reduce' });
await blockPosts(context, 'Test service unavailable');
await mockPrivateState(context);
await addMoneySession(context, loadEnv('development', process.cwd(), ''), origin);

const results = [];
try {
  for (const route of routes) {
    const page = await context.newPage();
    const path = routePath(route);
    try {
      await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
      await waitForIslands(page, { reloadUntil: 'load' });
      await page.addStyleTag({ content: HIDE_DEV_TOOLBAR });
      await page.waitForTimeout(400);
      const scan = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .exclude('astro-dev-toolbar')
        .analyze();
      const violations = scan.violations.map(({ id, impact, description, nodes }) => ({
        id,
        impact,
        description,
        nodes: nodes.map((node) => ({ target: node.target, html: node.html, summary: node.failureSummary })),
      }));
      results.push({ route: path, violations });
      console.log(`${path}: ${violations.map((violation) => `${violation.id}:${violation.nodes.length}`).join(', ') || 'PASS'}`);
    } catch (error) {
      results.push({ route: path, error: error.message });
      console.log(`${path}: FAILED ${error.message.split('\n')[0]}`);
    } finally {
      await page.close();
    }
    await writeFile(`${output}/results.json`, JSON.stringify(results, null, 2));
  }
} finally {
  await browser.close();
  await cleanup();
}
if (results.some((result) => result.error || result.violations.length)) process.exitCode = 1;
