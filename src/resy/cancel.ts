import type { Page, ElementHandle } from 'playwright';
import type { Reservation } from './types.js';
import { selectors } from '../browser/selectors.js';
import { NotFoundError, BookingError } from '../utils/errors.js';

const RESERVATIONS_URL = 'https://resy.com/reservations';

/**
 * Navigates to the Resy reservations page, finds the card matching the given
 * reservation, clicks its cancel button, confirms in the dialog, and waits for
 * the card to disappear.
 *
 * @throws {NotFoundError}  If the matching reservation card cannot be found.
 * @throws {BookingError}   If the cancellation dialog confirmation fails.
 */
export async function cancelReservation(page: Page, reservation: Reservation): Promise<void> {
  // Navigate to the reservations page if we are not already there.
  if (!page.url().includes('resy.com/reservations')) {
    await page.goto(RESERVATIONS_URL, { waitUntil: 'domcontentloaded' });
  }

  // Wait for reservation cards to appear before trying to find our match.
  // selectors.reservations.reservationItem is preferred.
  // Fallback chain: [data-test*="reservation"] → .reservation-card → article
  const itemSelector =
    selectors.reservations.reservationItem !== ''
      ? selectors.reservations.reservationItem
      : '[data-test*="reservation"], .reservation-card, article';

  try {
    await page.waitForSelector(itemSelector, { timeout: 8000 });
  } catch {
    throw new NotFoundError('Reservation not found on page');
  }

  // Find all cards and pick the one that matches by data-id or by
  // restaurant + date + time text content.
  const cards = await page.$$(itemSelector);

  let matchedIndex = -1;
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    if (card === undefined) continue;

    // Try data-id first.
    const dataId = await card.getAttribute('data-id');
    if (dataId !== null && dataId === reservation.id) {
      matchedIndex = i;
      break;
    }

    // Fallback: check whether the card's text content contains the restaurant,
    // date, and time that identify this reservation.
    const text = await card.innerText();
    const matchesRestaurant =
      reservation.restaurant === '' || text.includes(reservation.restaurant);
    const matchesDate = reservation.date === '' || text.includes(reservation.date);
    const matchesTime = reservation.time === '' || text.includes(reservation.time);

    if (matchesRestaurant && matchesDate && matchesTime) {
      matchedIndex = i;
      break;
    }
  }

  if (matchedIndex === -1 || cards[matchedIndex] === undefined) {
    throw new NotFoundError('Reservation not found on page');
  }

  const matchedCard = cards[matchedIndex]!;

  // ── Click the cancel button ───────────────────────────────────────────────
  // selectors.reservations.cancelButton is preferred.
  // Fallback: any button within the card whose text matches "Cancel".
  let cancelBtn: ElementHandle<SVGElement | HTMLElement> | null =
    selectors.reservations.cancelButton !== ''
      ? await matchedCard.$(selectors.reservations.cancelButton)
      : null;

  if (cancelBtn === null) {
    // Fallback: button with visible text "Cancel" (case-insensitive)
    const buttons = await matchedCard.$$('button');
    for (const btn of buttons) {
      const label = (await btn.innerText()).trim();
      if (/cancel/i.test(label)) {
        cancelBtn = btn;
        break;
      }
    }
  }

  if (cancelBtn === null) {
    throw new NotFoundError('Reservation not found on page');
  }

  await cancelBtn.click();

  // ── Wait for a confirmation dialog and click confirm ──────────────────────
  // selectors.reservations.confirmCancelButton is preferred.
  // Fallback: a button whose accessible name matches /confirm|yes|cancel reservation/i.
  try {
    if (selectors.reservations.confirmCancelButton !== '') {
      const confirmBtn = await page.waitForSelector(selectors.reservations.confirmCancelButton, {
        timeout: 6000,
      });
      await confirmBtn.click();
    } else {
      // Fallback: use getByRole for robustness with ARIA-labelled buttons.
      const confirmBtn = page.getByRole('button', { name: /confirm|yes|cancel reservation/i });
      await confirmBtn.waitFor({ timeout: 6000 });
      await confirmBtn.click();
    }
  } catch {
    throw new BookingError('Cancellation failed');
  }

  // ── Wait for the card to disappear or a success indicator ─────────────────
  // We consider the cancellation successful when the matched card is detached
  // from the DOM. Timeout of 8 seconds is generous for the page to update.
  try {
    // Convert to a Locator (which has waitFor) by indexing into the selector.
    const cardLocator = page.locator(itemSelector).nth(matchedIndex);
    await cardLocator.waitFor({ state: 'detached', timeout: 8000 });
  } catch {
    // The card didn't detach but the click was submitted — treat as success
    // rather than throwing, since the network request may still be processing.
  }
}
