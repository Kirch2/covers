import { Command } from 'commander';
import { select, confirm } from '@inquirer/prompts';
import { loadConfig } from '../config/index.js';
import { launchBrowser, closeBrowser, restoreSession } from '../browser/session.js';
import { getAvailableSlots, filterSlotsByTime, resolveVenue } from '../resy/search.js';
import { bookSlot } from '../resy/book.js';
import { resolveRestaurantName, resolveDate, resolvePartySize, resolveCity } from './shared.js';
import { spinner, success, error, info, printReservationDetails } from '../utils/display.js';
import { handleError } from '../utils/errors.js';
import type { Browser } from 'playwright';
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

/** Case-insensitive exact match, then substring match, on slot time. */
function findSlotByTime(slots: Slot[], time: string): Slot | undefined {
  const needle = time.toLowerCase();
  return (
    slots.find((s) => s.time.toLowerCase() === needle) ??
    slots.find((s) => s.time.toLowerCase().includes(needle))
  );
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
    const config = loadConfig();

    const restaurantName = await resolveRestaurantName(options.restaurant, config);
    const date = await resolveDate(options.date);
    const partySize = await resolvePartySize(options.party, config);
    const city = resolveCity(options.city, config);
    const timePreference: string | undefined =
      options.time !== undefined && options.time !== ''
        ? options.time
        : config.defaultTimePreference;

    const spin = spinner('Searching for available slots...');
    let browser: Browser | undefined;

    try {
      // Headed unless HEADLESS=true in the environment.
      const { browser: b, page } = await launchBrowser();
      browser = b;

      await restoreSession(page, config);
      const restaurant = await resolveVenue(page, restaurantName, city, config);
      const slots = await getAvailableSlots(page, restaurant, date, partySize);
      spin.stop();

      if (slots.length === 0) {
        info('No available slots found.');
        return;
      }

      // ── Determine which slot to book ──────────────────────────────────────
      let selectedSlot: Slot;

      if (options.slot !== undefined && options.slot !== '') {
        // --slot flag: book that exact time only — never a nearby substitute.
        const matched = findSlotByTime(slots, options.slot);
        if (matched === undefined) {
          error(
            `No slot found matching: ${options.slot}. Available: ${slots.map((s) => s.time).join(', ')}`,
          );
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

      const confirmed = await confirm({
        message: `Book ${restaurant.name} for ${partySize} on ${date} at ${selectedSlot.time}?`,
      });

      if (!confirmed) {
        info('Booking cancelled.');
        return;
      }

      const bookSpin = spinner('Booking reservation...');
      try {
        const reservation = await bookSlot(page, selectedSlot);
        bookSpin.stop();
        success('Reservation confirmed!');
        printReservationDetails(reservation);
      } catch (e: unknown) {
        bookSpin.stop();
        throw e;
      }
    } catch (e: unknown) {
      spin.stop();
      handleError(e, debug);
    } finally {
      if (browser !== undefined) {
        await closeBrowser(browser);
      }
    }
  });
