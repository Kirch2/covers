import { Command } from 'commander';
import { input, confirm } from '@inquirer/prompts';
import { loadConfig, saveConfig } from '../config/index.js';
import { launchBrowser, closeBrowser, restoreSession } from '../browser/session.js';
import { findRestaurant, getAvailableSlots, filterSlotsByTime, venueKey } from '../resy/search.js';
import { bookSlot, getPreferredSlot } from '../resy/book.js';
import { success, info } from '../utils/display.js';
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

    // ── 1. Load config ─────────────────────────────────────────────────────────
    const config = loadConfig();

    // ── 2. Resolve restaurant ──────────────────────────────────────────────────
    let restaurantName: string;
    if (options.restaurant !== undefined && options.restaurant !== '') {
      restaurantName = options.restaurant;
    } else if (config.defaultRestaurant !== undefined && config.defaultRestaurant !== '') {
      restaurantName = config.defaultRestaurant;
    } else {
      restaurantName = await input({ message: 'Restaurant name:' });
    }

    // ── 3. Resolve date ────────────────────────────────────────────────────────
    let date: string;
    if (options.date !== undefined && options.date !== '') {
      date = options.date;
    } else {
      date = await input({
        message: 'Date (YYYY-MM-DD):',
        validate: (value: string) =>
          /^\d{4}-\d{2}-\d{2}$/.test(value) || 'Please enter a date in YYYY-MM-DD format',
      });
    }

    // ── 4. Resolve party size ──────────────────────────────────────────────────
    let partySize: number;
    if (options.party !== undefined && options.party !== '') {
      const parsed = parseInt(options.party, 10);
      partySize = !isNaN(parsed) && parsed > 0 ? parsed : (config.defaultPartySize ?? 2);
    } else {
      const defaultSize = config.defaultPartySize ?? 2;
      const raw = await input({
        message: 'Party size:',
        default: String(defaultSize),
        validate: (value: string) => {
          const n = parseInt(value, 10);
          return (Number.isInteger(n) && n > 0) || 'Please enter a positive whole number';
        },
      });
      const parsed = parseInt(raw, 10);
      partySize = !isNaN(parsed) && parsed > 0 ? parsed : defaultSize;
    }

    // ── 5. Resolve time preference (optional) ─────────────────────────────────
    const timePreference: string | undefined =
      options.time !== undefined && options.time !== ''
        ? options.time
        : config.defaultTimePreference;

    // ── 6. Parse and clamp interval ────────────────────────────────────────────
    let interval = 60;
    if (options.interval !== undefined && options.interval !== '') {
      const parsed = parseInt(options.interval, 10);
      if (!isNaN(parsed)) {
        interval = parsed;
      }
    }
    if (interval < 30) {
      interval = 30;
      info('Interval clamped to minimum 30 seconds.');
    }

    // ── 7. Print watch summary ─────────────────────────────────────────────────
    info(
      `Watching for availability — restaurant: "${restaurantName}", date: ${date}, party: ${partySize}` +
        (timePreference !== undefined ? `, time: ${timePreference}` : '') +
        `, interval: ${interval}s`,
    );

    // ── 8. Launch browser ──────────────────────────────────────────────────────
    let browser: Browser | undefined;

    try {
      const { browser: b, page } = await launchBrowser(false);
      browser = b;

      // ── 9. Restore session ────────────────────────────────────────────────
      await restoreSession(page, config);

      // ── 10. Resolve restaurant once (use cache if available) ─────────────
      const city =
        options.city !== undefined && options.city !== ''
          ? options.city
          : (config.defaultCity ?? 'new-york-ny');
      const cachedUrl = config.venueCache?.[venueKey(restaurantName)];
      const restaurant = await findRestaurant(page, restaurantName, city, cachedUrl);
      info(`Found: ${restaurant.name} — ${restaurant.url.split('?')[0]}`);

      if (cachedUrl === undefined) {
        const cache = { ...(config.venueCache ?? {}), [venueKey(restaurantName)]: restaurant.url.split('?')[0] };
        saveConfig({ ...config, venueCache: cache });
      }

      // ── 11. SIGINT handler ────────────────────────────────────────────────
      let cycle = 0;
      const startTime = Date.now();

      const sigintHandler = async () => {
        process.stdout.write('\n');
        info('Watch stopped by user.');
        const elapsed = Date.now() - startTime;
        const totalSeconds = Math.floor(elapsed / 1000);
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

      // ── 11. Poll loop ─────────────────────────────────────────────────────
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

            let slotToBook = slots[0];

            if (auto) {
              // Auto-book: pick the best slot and book immediately
              if (timePreference !== undefined) {
                slotToBook = getPreferredSlot(slots, timePreference) ?? slots[0];
              }
            } else {
              // Prompt user before booking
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

              if (timePreference !== undefined) {
                slotToBook = getPreferredSlot(slots, timePreference) ?? slots[0];
              }
            }

            // Book the slot
            const reservation = await bookSlot(page, slotToBook);

            // Print confirmation details
            success('Reservation confirmed!');
            info('Restaurant: ' + reservation.restaurant);
            info('Date: ' + reservation.date + ' at ' + reservation.time);
            info('Party: ' + reservation.partySize + ' guests');
            if (reservation.confirmationCode !== undefined) {
              info('Confirmation: ' + reservation.confirmationCode);
            }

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
