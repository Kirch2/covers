import { Command } from 'commander';
import { select, confirm } from '@inquirer/prompts';
import { loadConfig } from '../config/index.js';
import { launchBrowser, closeBrowser, restoreSession } from '../browser/session.js';
import { getUpcomingReservations } from '../resy/list.js';
import { cancelReservation } from '../resy/cancel.js';
import { spinner, success, info } from '../utils/display.js';
import { handleError } from '../utils/errors.js';
import type { Reservation } from '../resy/types.js';

interface CancelOptions {
  debug: boolean;
}

export const cancelCommand = new Command('cancel')
  .description('Cancel an upcoming Resy reservation (interactive picker)')
  .option('--debug', 'print full stack traces on error', false)
  .action(async (options: CancelOptions) => {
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

      // ── 4. Fetch upcoming reservations ──────────────────────────────────────
      const reservations = await getUpcomingReservations(page);

      // ── 5. Stop spinner ─────────────────────────────────────────────────────
      spin.stop();

      // ── 6. Handle empty list ─────────────────────────────────────────────────
      if (reservations.length === 0) {
        info('No upcoming reservations to cancel.');
        return;
      }

      // ── 7. Interactive reservation picker ────────────────────────────────────
      const selectedReservation = await select<Reservation>({
        message: 'Which reservation would you like to cancel?',
        choices: reservations.map((res) => ({
          name: `${res.restaurant} — ${res.date} at ${res.time} (${res.partySize} guest${res.partySize !== 1 ? 's' : ''})`,
          value: res,
        })),
      });

      // ── 8. Confirm with user ─────────────────────────────────────────────────
      const confirmed = await confirm({
        message: 'Cancel this reservation? This cannot be undone.',
        default: false,
      });

      if (!confirmed) {
        info('Cancelled.');
        return;
      }

      // ── 9. Perform cancellation ──────────────────────────────────────────────
      const cancelSpin = spinner('Cancelling reservation...');

      try {
        await cancelReservation(page, selectedReservation);
        cancelSpin.stop();
        success('Reservation cancelled.');
      } catch (e: unknown) {
        cancelSpin.stop();
        throw e;
      }
    } catch (e: unknown) {
      spin.stop();
      handleError(e, debug);
    } finally {
      // ── 10. Always close browser ─────────────────────────────────────────────
      if (browser !== undefined) {
        await closeBrowser(browser);
      }
    }
  });
