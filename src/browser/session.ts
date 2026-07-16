import { chromium, Browser, Page } from 'playwright';
import { Config } from '../resy/types.js';
import { selectors } from './selectors.js';

export async function launchBrowser(headless?: boolean): Promise<{ browser: Browser; page: Page }> {
  // Determine headless mode: parameter overrides env var, env var defaults to true
  let resolvedHeadless: boolean;
  if (headless !== undefined) {
    resolvedHeadless = headless;
  } else {
    resolvedHeadless = process.env['HEADLESS'] === 'true';
  }

  const browser = await chromium.launch({ headless: resolvedHeadless });

  // Create context with NYC geolocation so Resy's location picker defaults to
  // New York rather than the machine's physical location.
  const context = await browser.newContext({
    geolocation: { latitude: 40.7580, longitude: -73.9855 }, // Times Square, NYC
    permissions: ['geolocation'],
    locale: 'en-US',
    timezoneId: 'America/New_York',
  });

  const page = await context.newPage();
  return { browser, page };
}

export async function closeBrowser(browser: Browser): Promise<void> {
  try {
    await browser.close();
  } catch {
    // Never throw from cleanup
  }
}

export async function saveSession(
  page: Page,
  config: Config,
  saveConfigFn: (_config: Config) => void,
): Promise<void> {
  const allCookies = await page.context().cookies();
  const resCookies = allCookies.filter((cookie) => cookie.domain.includes('resy.com'));
  saveConfigFn({ ...config, sessionCookies: resCookies });
}

export async function restoreSession(page: Page, config: Config): Promise<void> {
  if (!config.sessionCookies || config.sessionCookies.length === 0) {
    return;
  }
  await page.context().addCookies(config.sessionCookies);
}

export async function isLoggedIn(page: Page): Promise<boolean> {
  const currentUrl = page.url();
  if (!currentUrl.includes('resy.com')) {
    await page.goto('https://resy.com');
  }

  // If the loggedInIndicator selector is populated, try waiting for it
  if (selectors.auth.loggedInIndicator !== '') {
    try {
      await page.waitForSelector(selectors.auth.loggedInIndicator, { timeout: 5000 });
      return true;
    } catch {
      return false;
    }
  }

  // Fallback: check for an auth_token cookie
  const cookies = await page.context().cookies();
  return cookies.some((cookie) => cookie.name === 'auth_token');
}
