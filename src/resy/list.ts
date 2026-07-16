import type { Page } from 'playwright';
import type { Reservation } from './types.js';
import { selectors } from '../browser/selectors.js';

const RESERVATIONS_URL = 'https://resy.com/reservations';

/**
 * Navigates to the Resy reservations page and scrapes all upcoming reservations.
 *
 * Never throws for an empty list — returns [] if the page has no cards.
 */
export async function getUpcomingReservations(page: Page): Promise<Reservation[]> {
  await page.goto(RESERVATIONS_URL, { waitUntil: 'domcontentloaded' });

  // Wait briefly for the page to hydrate; ignore timeout if no cards appear.
  try {
    // selectors.reservations.reservationItem is the preferred selector.
    // Fallback chain: [data-test*="reservation"] → .reservation-card → article
    const itemSelector =
      selectors.reservations.reservationItem !== ''
        ? selectors.reservations.reservationItem
        : '[data-test*="reservation"], .reservation-card, article';

    await page.waitForSelector(itemSelector, { timeout: 8000 });
  } catch {
    // No reservation cards found — return empty array without throwing.
    return [];
  }

  // Determine which card selector to use.
  // selectors.reservations.reservationItem is preferred; fall back to common patterns.
  const cardSelector =
    selectors.reservations.reservationItem !== ''
      ? selectors.reservations.reservationItem
      : '[data-test*="reservation"], .reservation-card, article';

  const cards = await page.$$(cardSelector);

  if (cards.length === 0) {
    return [];
  }

  const reservations: Reservation[] = [];

  for (const card of cards) {
    // ── Restaurant name ──────────────────────────────────────────────────────
    // selectors.reservations.restaurantName is preferred.
    // Fallback: first h1/h2/h3/h4 element, then any element with "name" in its class.
    let restaurant = '';
    if (selectors.reservations.restaurantName !== '') {
      const el = await card.$(selectors.reservations.restaurantName);
      restaurant = (await el?.innerText()) ?? '';
    }
    if (restaurant === '') {
      const headingEl = await card.$('h1, h2, h3, h4, [class*="name"], [class*="title"]');
      restaurant = (await headingEl?.innerText()) ?? '';
    }
    restaurant = restaurant.trim();

    // ── Date ─────────────────────────────────────────────────────────────────
    // selectors.reservations.reservationDate is preferred.
    // Fallback: element whose text matches a YYYY-MM-DD or Month D, YYYY pattern.
    let date = '';
    if (selectors.reservations.reservationDate !== '') {
      const el = await card.$(selectors.reservations.reservationDate);
      date = (await el?.innerText()) ?? '';
    }
    if (date === '') {
      const allText = await card.$$('*');
      for (const el of allText) {
        const text = (await el.innerText()).trim();
        if (/\d{4}-\d{2}-\d{2}/.test(text) || /\b\w+ \d{1,2},\s*\d{4}\b/.test(text)) {
          date = text;
          break;
        }
      }
    }
    date = date.trim();

    // ── Time ─────────────────────────────────────────────────────────────────
    // selectors.reservations.reservationTime is preferred.
    // Fallback: element whose text matches a 12-hour time pattern (e.g. "7:30 PM").
    let time = '';
    if (selectors.reservations.reservationTime !== '') {
      const el = await card.$(selectors.reservations.reservationTime);
      time = (await el?.innerText()) ?? '';
    }
    if (time === '') {
      const allText = await card.$$('*');
      for (const el of allText) {
        const text = (await el.innerText()).trim();
        if (/\d{1,2}:\d{2}\s*(AM|PM)/i.test(text)) {
          time = text;
          break;
        }
      }
    }
    time = time.trim();

    // ── Party size ───────────────────────────────────────────────────────────
    // Look for a digit near "guest" or "people" text; default to 2 if not found.
    let partySize = 2;
    const cardText = await card.innerText();
    const guestMatch = cardText.match(/(\d+)\s+(?:guest|people|person)/i);
    if (guestMatch?.[1] !== undefined) {
      const parsed = parseInt(guestMatch[1], 10);
      if (!isNaN(parsed) && parsed > 0) {
        partySize = parsed;
      }
    }

    // ── Reservation ID ───────────────────────────────────────────────────────
    // Prefer data-id attribute on the card element.
    // Fallback: generate a deterministic string from restaurant + date + time.
    const dataId = await card.getAttribute('data-id');
    const id =
      dataId !== null && dataId !== ''
        ? dataId
        : `${restaurant}|${date}|${time}`.replace(/\s+/g, '-').toLowerCase();

    // ── Confirmation code ─────────────────────────────────────────────────────
    // Look for text immediately following a "Confirmation" label; undefined if absent.
    let confirmationCode: string | undefined;
    const confirmMatch = cardText.match(/Confirmation[:\s#]*([A-Z0-9-]{4,})/i);
    if (confirmMatch?.[1] !== undefined) {
      confirmationCode = confirmMatch[1].trim();
    }

    // Only include the card if we scraped at least a restaurant name or a date.
    if (restaurant !== '' || date !== '') {
      reservations.push({ id, restaurant, date, time, partySize, confirmationCode });
    }
  }

  return reservations;
}
