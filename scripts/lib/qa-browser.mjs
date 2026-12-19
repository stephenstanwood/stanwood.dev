/** Shared browser setup for the scripts/qa-app*.mjs checks. */
import { createHash } from 'node:crypto';

export const HIDE_DEV_TOOLBAR = 'astro-dev-toolbar{display:none!important}';

/** The value after a `--flag value` pair, or the fallback when the flag is absent. */
export function flagValue(flag, fallback) {
  const index = process.argv.indexOf(flag);
  return index === -1 ? fallback : process.argv[index + 1];
}

export function routePath(route) {
  return route === '/' ? '/' : `/${route}`;
}

/** Answer every POST locally so a check never writes to a live service. */
export async function blockPosts(context, errorMessage = 'Test only') {
  await context.route('**/*', (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    return route.fulfill({ status: 503, json: { error: errorMessage } });
  });
}

/** Session cookie for a private page whose token is the password's SHA-256 (src/lib/auth.ts). */
export function passwordCookie(name, password, url) {
  return { name, value: createHash('sha256').update(password).digest('hex'), url };
}

export async function addMoneySession(context, env, origin) {
  if (!env.MONEY_PASSWORD) return;
  await context.addCookies([passwordCookie('money_session', env.MONEY_PASSWORD, origin)]);
}

/**
 * Wait for the page's React islands to hydrate, reloading up to twice before giving up.
 */
export async function waitForIslands(page, { timeout = 8000, reloadUntil = 'domcontentloaded', failureMessage } = {}) {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await page.waitForFunction(
        () => !document.querySelector('astro-island[ssr][client="load"],astro-island[ssr][client="only"]'),
        {},
        { timeout },
      );
      return;
    } catch (error) {
      if (attempt === maxAttempts) throw failureMessage ? new Error(failureMessage) : error;
      await page.reload({ waitUntil: reloadUntil });
    }
  }
}
