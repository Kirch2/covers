import { Page } from 'playwright';
import { Config } from '../resy/types.js';
import { selectors } from '../browser/selectors.js';
import { AuthError } from '../utils/errors.js';

/**
 * Log in to resy.com using email and password.
 *
 * Flow: nav "Log in" → phone modal → "Log in with email & password" → email form → submit.
 * Selectors are defined in src/browser/selectors.ts.
 */
export async function login(page: Page, email: string, password: string): Promise<void> {
  // ── 1. Navigate to resy.com ────────────────────────────────────────────────
  await page.goto('https://resy.com', { waitUntil: 'domcontentloaded' });

  // ── 2. Click the nav "Log in" button ──────────────────────────────────────
  await page.locator(selectors.auth.loginTrigger).click();

  // ── 3. Resy opens a phone-number modal first — switch to email/password ───
  // Wait for the "Log in with email & password" button to appear, then click it.
  const emailLoginBtn = page.locator(selectors.auth.emailLoginButton);
  await emailLoginBtn.waitFor({ state: 'visible', timeout: 10_000 });
  await emailLoginBtn.click();

  // ── 4. Wait for the email input ───────────────────────────────────────────
  const emailLocator = page.locator(selectors.auth.emailInput);
  await emailLocator.waitFor({ state: 'visible', timeout: 10_000 });

  // ── 5. Fill email ─────────────────────────────────────────────────────────
  await emailLocator.fill(email);

  // ── 6. Fill password ──────────────────────────────────────────────────────
  const passwordLocator = page.locator(selectors.auth.passwordInput);
  await passwordLocator.fill(password);

  // ── 7. Click the submit button ────────────────────────────────────────────
  await page.locator(selectors.auth.submitButton).click();

  // Give the SPA a moment to process the auth response and re-render the nav.
  await page.waitForTimeout(2000);

  // ── 8. Wait up to 10 s for success or failure ─────────────────────────────
  // We race three outcomes:
  //   a) A "logged-in indicator" element appears   → success
  //   b) An "error message" element appears        → invalid credentials
  //   c) An auth_token cookie is set               → success (cookie fallback)
  //
  // Selector fallback notes:
  //   loggedInIndicator — if empty, we rely solely on the auth_token cookie.
  //   errorMessage      — if empty, we look for common error-text patterns
  //                       via getByText or ARIA role="alert".

  const TIMEOUT_MS = 15_000;
  const POLL_INTERVAL_MS = 250;

  type Outcome = 'success' | 'error' | 'timeout';

  const outcome = await new Promise<Outcome>((resolve) => {
    const deadline = Date.now() + TIMEOUT_MS;

    const check = async (): Promise<void> => {
      if (Date.now() >= deadline) {
        resolve('timeout');
        return;
      }

      // ── Check for error message ──────────────────────────────────────────
      // Fallback: if no CSS selector is configured, look for an ARIA
      // role="alert" element or visible text containing common error phrases.
      let errorVisible = false;
      if (selectors.auth.errorMessage !== '') {
        errorVisible = await page
          .locator(selectors.auth.errorMessage)
          .isVisible()
          .catch(() => false);
      } else {
        const alert = page.getByRole('alert');
        const alertVisible = await alert.isVisible().catch(() => false);
        if (alertVisible) {
          errorVisible = true;
        } else {
          // Text-based fallback for common Resy error copy.
          const errText = page.getByText(/invalid|incorrect|wrong|error/i);
          errorVisible = await errText.isVisible().catch(() => false);
        }
      }

      if (errorVisible) {
        resolve('error');
        return;
      }

      // ── Check for success indicator ──────────────────────────────────────
      // Fallback: if no CSS selector is configured, check for the auth_token
      // cookie that Resy sets upon successful authentication.
      let successDetected = false;
      if (selectors.auth.loggedInIndicator !== '') {
        successDetected = await page
          .locator(selectors.auth.loggedInIndicator)
          .isVisible()
          .catch(() => false);
      }

      if (!successDetected) {
        // Cookie fallback — check for auth_token regardless of selector config.
        const cookies = await page.context().cookies().catch(() => []);
        successDetected = cookies.some((c) => c.name === 'auth_token');
      }

      if (successDetected) {
        resolve('success');
        return;
      }

      // Neither outcome yet — schedule another check.
      setTimeout(() => { void check(); }, POLL_INTERVAL_MS);
    };

    void check();
  });

  // ── 9 & 10. Resolve the outcome ───────────────────────────────────────────
  if (outcome === 'error') {
    throw new AuthError('Login failed: invalid credentials');
  }
  if (outcome === 'timeout') {
    throw new AuthError('Login timed out');
  }
  // outcome === 'success' — fall through, function returns void.
}

/**
 * Log out by clearing all session state from both the config store and the
 * live browser context.
 *
 * No selector lookups are needed here — logout is achieved by destroying
 * the persisted cookies rather than navigating through a UI logout flow.
 */
export async function logout(
  page: Page,
  config: Config,
  saveConfigFn: (_config: Config) => void,
): Promise<void> {
  // 1. Remove session cookies from the persisted config.
  saveConfigFn({ ...config, sessionCookies: [] });

  // 2. Clear all cookies from the live browser context so the current session
  //    is invalidated immediately without needing to close the browser.
  await page.context().clearCookies();
}
