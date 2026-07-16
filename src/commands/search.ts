import { Command } from 'commander';
import { input } from '@inquirer/prompts';
import ora from 'ora';
import { loadConfig, saveConfig } from '../config/index.js';
import { launchBrowser, closeBrowser, restoreSession } from '../browser/session.js';
import { findRestaurant, getAvailableSlots, filterSlotsByTime, venueKey } from '../resy/search.js';
import { printSlots } from '../utils/display.js';
import { handleError } from '../utils/errors.js';

interface SearchOptions {
  restaurant?: string;
  date?: string;
  party?: string;
  time?: string;
  city?: string;
  debug: boolean;
}

export const searchCommand = new Command('search')
  .description('Search for available reservation slots at a restaurant')
  .option('-r, --restaurant <name>', 'restaurant name to search')
  .option('-d, --date <date>', 'date in YYYY-MM-DD format')
  .option('-p, --party <size>', 'party size (number)')
  .option('-t, --time <time>', 'preferred time, e.g. "7:30 PM"')
  .option('-c, --city <slug>', 'Resy city slug, e.g. "new-york-ny"')
  .option('--debug', 'print full stack traces on error', false)
  .action(async (options: SearchOptions) => {
    const { debug } = options;

    // ── 1. Load config ────────────────────────────────────────────────────────
    const config = loadConfig();

    // ── 2. Resolve restaurant ─────────────────────────────────────────────────
    let restaurant: string;
    if (options.restaurant !== undefined && options.restaurant !== '') {
      restaurant = options.restaurant;
    } else if (config.defaultRestaurant !== undefined && config.defaultRestaurant !== '') {
      restaurant = config.defaultRestaurant;
    } else {
      restaurant = await input({ message: 'Restaurant name:' });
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

    // ── 5. Resolve time (optional — no prompt if omitted) ─────────────────────
    const timePreference: string | undefined =
      options.time !== undefined && options.time !== '' ? options.time : undefined;

    // ── 6. Start spinner ──────────────────────────────────────────────────────
    const spin = ora('Searching for available slots...').start();

    let browser: import('playwright').Browser | undefined;

    try {
      // ── 7. Launch browser (headless) ──────────────────────────────────────
      const { browser: b, page } = await launchBrowser(false);
      browser = b;

      // ── 8. Restore session ────────────────────────────────────────────────
      await restoreSession(page, config);

      // ── 9. Find restaurant (use cache if available) ───────────────────────
      const city =
        options.city !== undefined && options.city !== ''
          ? options.city
          : (config.defaultCity ?? 'new-york-ny');
      const cachedUrl = config.venueCache?.[venueKey(restaurant)];
      const restaurantResult = await findRestaurant(page, restaurant, city, cachedUrl);

      // Cache the resolved venue URL for future runs.
      if (cachedUrl === undefined) {
        const cache = { ...(config.venueCache ?? {}), [venueKey(restaurant)]: restaurantResult.url.split('?')[0] };
        saveConfig({ ...config, venueCache: cache });
      }

      // ── 10. Get available slots ───────────────────────────────────────────
      let slots = await getAvailableSlots(page, restaurantResult, date, partySize);

      // ── 11. Filter by time preference if provided ─────────────────────────
      if (timePreference !== undefined) {
        slots = filterSlotsByTime(slots, timePreference);
      }

      // ── 12. Stop spinner ──────────────────────────────────────────────────
      spin.stop();

      // ── 13. Print results ─────────────────────────────────────────────────
      printSlots(slots);
    } catch (e: unknown) {
      // ── 14. Handle errors ─────────────────────────────────────────────────
      spin.stop();
      handleError(e, debug);
    } finally {
      // ── 15. Always close browser ──────────────────────────────────────────
      if (browser !== undefined) {
        await closeBrowser(browser);
      }
    }
  });
