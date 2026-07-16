import { Command } from 'commander';
import { confirm } from '@inquirer/prompts';
import { loadConfig } from '../config/index.js';
import { launchBrowser, closeBrowser, restoreSession } from '../browser/session.js';
import { getAvailableSlots, filterSlotsByTime, resolveVenue } from '../resy/search.js';
import { bookSlot, getPreferredSlot } from '../resy/book.js';
import { resolveRestaurantName, resolveDate, resolvePartySize, resolveCity } from './shared.js';
import { success, info, printReservationDetails } from '../utils/display.js';
import { handleError } from '../utils/errors.js';
import type { Browser } from 'playwright';

interface WatchOptions {
  restaurant?: string;
  date?: string;
  party?: string;
  time?: string;
  interval?: string;
  city?: string;
  auto: boolean;
  debug: boolean;
}

const MIN_INTERVAL_SECONDS = 30;

export const watchCommand = new Command('watch')
  .description('Watch for reservation availability and book when a slot opens')
  .option('-r, --restaurant <name>', 'restaurant to watch')
  .option('-d, --date <date>', 'date in YYYY-MM-DD format')
  .option('-p, --party <size>', 'party size (number)')
  .option('-t, --time <time>', 'preferred time, e.g. "7:30 PM"')
  .option('-i, --interval <seconds>', 'polling interval in seconds (default: 60)')
  .option('-c, --city <slug>', 'Resy city slug, e.g. "new-york-ny"')
  .option('--auto', 'auto-book without confirmation prompt when a slot is found', false)
  .option('--debug', 'print full stack traces on error', false)
  .action(async (options: WatchOptions) => {
    const { debug, auto } = options;
    const config = loadConfig();

    const restaurantName = await resolveRestaurantName(options.restaurant, config);
    const date = await resolveDate(options.date);
    const partySize = await resolvePartySize(options.party, config);
    const city = resolveCity(options.city, config);
    const timePreference: string | undefined =
      options.time !== undefined && options.time !== ''
        ? options.time
        : config.defaultTimePreference;

    // ── Parse and clamp interval ────────────────────────────────────────────
    let interval = 60;
    if (options.interval !== undefined && options.interval !== '') {
      const parsed = parseInt(options.interval, 10);
      if (!isNaN(parsed)) {
        interval = parsed;
      }
    }
    if (interval < MIN_INTERVAL_SECONDS) {
      interval = MIN_INTERVAL_SECONDS;
      info(`Interval clamped to minimum ${MIN_INTERVAL_SECONDS} seconds.`);
    }

    info(
      `Watching for availability — restaurant: "${restaurantName}", date: ${date}, party: ${partySize}` +
        (timePreference !== undefined ? `, time: ${timePreference}` : '') +
        `, interval: ${interval}s`,
    );

    let browser: Browser | undefined;

    try {
      // Headed unless HEADLESS=true in the environment.
      const { browser: b, page } = await launchBrowser();
      browser = b;

      await restoreSession(page, config);

      // Resolve the restaurant once before the poll loop starts.
      const restaurant = await resolveVenue(page, restaurantName, city, config);
      info(`Found: ${restaurant.name} — ${restaurant.url.split('?')[0]}`);

      // ── SIGINT handler ──────────────────────────────────────────────────
      let cycle = 0;
      const startTime = Date.now();

      const sigintHandler = async () => {
        process.stdout.write('\n');
        info('Watch stopped by user.');
        const totalSeconds = Math.floor((Date.now() - startTime) / 1000);
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        info(`Total watch time: ${minutes}m ${seconds}s | Cycles: ${cycle}`);
        if (browser !== undefined) {
          await closeBrowser(browser);
        }
        process.exit(0);
      };

      process.on('SIGINT', () => {
        sigintHandler().catch(() => process.exit(0));
      });

      // ── Poll loop ───────────────────────────────────────────────────────
      while (true) {
        cycle++;
        info(`[${new Date().toLocaleTimeString()}] Cycle ${cycle} — checking...`);

        try {
          let slots = await getAvailableSlots(page, restaurant, date, partySize);

          if (timePreference !== undefined) {
            const filtered = filterSlotsByTime(slots, timePreference);
            if (filtered.length > 0) {
              slots = filtered;
            }
          }

          if (slots.length > 0) {
            success('Slot found: ' + slots[0].time);

            if (!auto) {
              const shouldBook = await confirm({
                message: 'Book this slot? (watching will stop)',
              });

              if (!shouldBook) {
                info('Skipping. Continuing to watch...');
                await new Promise<void>((resolve) =>
                  setTimeout(resolve, interval * 1000),
                );
                continue;
              }
            }

            const slotToBook =
              timePreference !== undefined
                ? (getPreferredSlot(slots, timePreference) ?? slots[0])
                : slots[0];

            const reservation = await bookSlot(page, slotToBook);
            success('Reservation confirmed!');
            printReservationDetails(reservation);
            break;
          } else {
            info(`No slots found. Next check in ${interval}s.`);
          }
        } catch (e: unknown) {
          // Don't crash the loop on transient errors — log and continue
          info('Error during check: ' + (e instanceof Error ? e.message : String(e)));
        }

        // Wait for interval before next cycle
        await new Promise<void>((resolve) => setTimeout(resolve, interval * 1000));
      }
    } catch (e: unknown) {
      handleError(e, debug);
    } finally {
      if (browser !== undefined) {
        await closeBrowser(browser);
      }
    }
  });
