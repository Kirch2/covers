import { Command } from 'commander';
import { input, select, confirm } from '@inquirer/prompts';
import ora from 'ora';
import { loadConfig, saveConfig } from '../config/index.js';
import { launchBrowser, closeBrowser, restoreSession } from '../browser/session.js';
import { findRestaurant, getAvailableSlots, filterSlotsByTime, venueKey } from '../resy/search.js';
import { bookSlot, getPreferredSlot } from '../resy/book.js';
import { success, error, info } from '../utils/display.js';
import { handleError } from '../utils/errors.js';
import type { Slot } from '../resy/types.js';

interface BookOptions {
  restaurant?: string;
  date?: string;
  party?: string;
  time?: string;
  slot?: string;
  city?: string;
  debug: boolean;
}

export const bookCommand = new Command('book')
  .description('Book a reservation at a restaurant')
  .option('-r, --restaurant <name>', 'restaurant name')
  .option('-d, --date <date>', 'date in YYYY-MM-DD format')
  .option('-p, --party <size>', 'party size (number)')
  .option('-t, --time <time>', 'preferred time, e.g. "7:30 PM"')
  .option('-s, --slot <time>', 'exact slot to book, skips interactive picker, e.g. "7:30 PM"')
  .option('-c, --city <slug>', 'Resy city slug, e.g. "new-york-ny"')
  .option('--debug', 'print full stack traces on error', false)
  .action(async (options: BookOptions) => {
    const { debug } = options;

    // ── 1. Load config ────────────────────────────────────────────────────────
    const config = loadConfig();

    // ── 2. Resolve restaurant ─────────────────────────────────────────────────
    let restaurantName: string;
    if (options.restaurant !== undefined && options.restaurant !== '') {
      restaurantName = options.restaurant;
    } else if (config.defaultRestaurant !== undefined && config.defaultRestaurant !== '') {
      restaurantName = config.defaultRestaurant;
    } else {
      restaurantName = await input({ message: 'Restaurant name:' });
    }

    // ── 3. Resolve date ───────────────────────────────────────────────────────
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

    // ── 4. Resolve party size ─────────────────────────────────────────────────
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

    // ── 5. Resolve time preference (optional, fallback to config) ─────────────
    const timePreference: string | undefined =
      options.time !== undefined && options.time !== ''
        ? options.time
        : config.defaultTimePreference;

    // ── 6. Start spinner ──────────────────────────────────────────────────────
    const spin = ora('Searching for available slots...').start();

    let browser: import('playwright').Browser | undefined;

    try {
      // ── 7. Launch browser (headless) ─────────────────────────────────────
      const { browser: b, page } = await launchBrowser(false);
      browser = b;

      // ── 8. Restore session ───────────────────────────────────────────────
      await restoreSession(page, config);

      // ── 9. Find restaurant (use cache if available) ──────────────────────
      const city =
        options.city !== undefined && options.city !== ''
          ? options.city
          : (config.defaultCity ?? 'new-york-ny');
      const cachedUrl = config.venueCache?.[venueKey(restaurantName)];
      const restaurant = await findRestaurant(page, restaurantName, city, cachedUrl);

      if (cachedUrl === undefined) {
        const cache = { ...(config.venueCache ?? {}), [venueKey(restaurantName)]: restaurant.url.split('?')[0] };
        saveConfig({ ...config, venueCache: cache });
      }

      // ── 10. Get available slots ──────────────────────────────────────────
      const slots = await getAvailableSlots(page, restaurant, date, partySize);

      // ── 11. Stop spinner ─────────────────────────────────────────────────
      spin.stop();

      // ── 12. Handle no slots ──────────────────────────────────────────────
      if (slots.length === 0) {
        info('No available slots found.');
        return;
      }

      // ── 13. Determine which slot to book ─────────────────────────────────
      let selectedSlot: Slot;

      if (options.slot !== undefined && options.slot !== '') {
        // --slot flag: find exact match
        const slotTime = options.slot;
        const matched = getPreferredSlot(slots, slotTime);
        if (matched === undefined) {
          error('No slot found matching: ' + slotTime);
          return;
        }
        selectedSlot = matched;
      } else {
        // Interactive picker — optionally filtered by time preference
        let pickerSlots = slots;
        if (timePreference !== undefined) {
          const filtered = filterSlotsByTime(slots, timePreference);
          if (filtered.length > 0) {
            pickerSlots = filtered;
          }
        }

        selectedSlot = await select<Slot>({
          message: 'Select a time slot:',
          choices: pickerSlots.map((s) => ({
            name: `${s.time} — ${s.tableType} (${s.partySize} top)`,
            value: s,
          })),
        });
      }

      // ── 14. Confirm with user ────────────────────────────────────────────
      const confirmed = await confirm({
        message: `Book ${restaurant.name} for ${partySize} on ${date} at ${selectedSlot.time}?`,
      });

      if (!confirmed) {
        info('Booking cancelled.');
        return;
      }

      // ── 15. Start booking spinner ────────────────────────────────────────
      const bookSpin = ora('Booking reservation...').start();

      let reservation: import('../resy/types.js').Reservation;
      try {
        // ── 16. Book the slot ──────────────────────────────────────────────
        reservation = await bookSlot(page, selectedSlot);
        bookSpin.stop();
      } catch (e: unknown) {
        bookSpin.stop();
        throw e;
      }

      // ── 17. Print confirmation ───────────────────────────────────────────
      success('Reservation confirmed!');
      info('Restaurant: ' + reservation.restaurant);
      info('Date: ' + reservation.date + ' at ' + reservation.time);
      info('Party: ' + reservation.partySize + ' guests');
      if (reservation.confirmationCode !== undefined) {
        info('Confirmation: ' + reservation.confirmationCode);
      }
    } catch (e: unknown) {
      // ── 18. Handle errors ────────────────────────────────────────────────
      spin.stop();
      handleError(e, debug);
    } finally {
      // ── 19. Always close browser ─────────────────────────────────────────
      if (browser !== undefined) {
        await closeBrowser(browser);
      }
    }
  });
