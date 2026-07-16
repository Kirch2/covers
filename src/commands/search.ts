import { Command } from 'commander';
import { loadConfig } from '../config/index.js';
import { launchBrowser, closeBrowser, restoreSession } from '../browser/session.js';
import { getAvailableSlots, filterSlotsByTime, resolveVenue } from '../resy/search.js';
import { resolveRestaurantName, resolveDate, resolvePartySize, resolveCity } from './shared.js';
import { spinner, printSlots } from '../utils/display.js';
import { handleError } from '../utils/errors.js';
import type { Browser } from 'playwright';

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
    const config = loadConfig();

    const restaurantName = await resolveRestaurantName(options.restaurant, config);
    const date = await resolveDate(options.date);
    const partySize = await resolvePartySize(options.party, config);
    const city = resolveCity(options.city, config);
    // Optional — no prompt if omitted.
    const timePreference: string | undefined =
      options.time !== undefined && options.time !== '' ? options.time : undefined;

    const spin = spinner('Searching for available slots...');
    let browser: Browser | undefined;

    try {
      // Headed unless HEADLESS=true in the environment.
      const { browser: b, page } = await launchBrowser();
      browser = b;

      await restoreSession(page, config);
      const restaurant = await resolveVenue(page, restaurantName, city, config);

      let slots = await getAvailableSlots(page, restaurant, date, partySize);
      if (timePreference !== undefined) {
        slots = filterSlotsByTime(slots, timePreference);
      }

      spin.stop();
      printSlots(slots);
    } catch (e: unknown) {
      spin.stop();
      handleError(e, debug);
    } finally {
      if (browser !== undefined) {
        await closeBrowser(browser);
      }
    }
  });
