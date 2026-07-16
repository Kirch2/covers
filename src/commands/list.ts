import { Command } from 'commander';
import { loadConfig } from '../config/index.js';
import { launchBrowser, closeBrowser, restoreSession } from '../browser/session.js';
import { getUpcomingReservations } from '../resy/list.js';
import { spinner, printReservations } from '../utils/display.js';
import { handleError } from '../utils/errors.js';

interface ListOptions {
  debug: boolean;
}

export const listCommand = new Command('list')
  .description('List your upcoming Resy reservations')
  .option('--debug', 'print full stack traces on error', false)
  .action(async (options: ListOptions) => {
    const { debug } = options;

    // ── 1. Load config ────────────────────────────────────────────────────────
    const config = loadConfig();

    let browser: import('playwright').Browser | undefined;
    const spin = spinner('Fetching your reservations...');

    try {
      // ── 2. Launch browser (headless) ────────────────────────────────────────
      const { browser: b, page } = await launchBrowser(false);
      browser = b;

      // ── 3. Restore session ──────────────────────────────────────────────────
      await restoreSession(page, config);

      // ── 4. Fetch reservations ───────────────────────────────────────────────
      const reservations = await getUpcomingReservations(page);

      // ── 5. Stop spinner and print ───────────────────────────────────────────
      spin.stop();
      printReservations(reservations);
    } catch (e: unknown) {
      spin.stop();
      handleError(e, debug);
    } finally {
      // ── 6. Always close browser ─────────────────────────────────────────────
      if (browser !== undefined) {
        await closeBrowser(browser);
      }
    }
  });
