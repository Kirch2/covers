import { type Page } from 'playwright';
import { type Slot, type Reservation } from '../resy/types.js';
import { selectors } from '../browser/selectors.js';
import { BookingError } from '../utils/errors.js';
import { parseTimeString } from '../utils/date.js';

// ---------------------------------------------------------------------------
// bookSlot
// ---------------------------------------------------------------------------

/**
 * Complete a full Resy reservation booking flow for the given slot.
 *
 * Pre-condition: the page is already on the restaurant's availability page.
 *
 * Flow:
 *   1. Locate and click the slot button matching slot.time.
 *   2. Wait for the booking confirmation/detail screen.
 *   3. Click the primary confirm button.
 *   4. If a final confirm button appears, click that too.
 *   5. Wait for a confirmation code or an error message.
 *   6. Scrape reservation details and return a Reservation object.
 *
 * Throws BookingError when:
 *   - The slot button is no longer on the page (slot taken).
 *   - Resy returns a booking error message after submission.
 */
export async function bookSlot(page: Page, slot: Slot): Promise<Reservation> {
  // -------------------------------------------------------------------------
  // Step 1 — locate and click the slot button
  // -------------------------------------------------------------------------

  // Fallback chain for the slot button:
  //   1. selectors.booking.confirmButton (CSS selector; filled once Resy DOM is known)
  //   2. Any <button> whose visible text matches the slot time ("7:30 PM")
  //
  // NOTE: The task spec says to use selectors.booking.confirmButton to find the
  // slot button when non-empty. That selector is intended for the flow-confirm
  // step but is re-used here as the primary CSS hint for the slot itself.
  let slotButton;
  if (selectors.booking.confirmButton !== '') {
    // Primary: use the configured CSS selector to find the slot button
    slotButton = page.locator(selectors.booking.confirmButton).first();
  } else {
    // Fallback: find a <button> whose text contains the slot time string.
    // This is reliable because Resy renders each available time as button text.
    slotButton = page
      .locator('button')
      .filter({ hasText: slot.time })
      .first();
  }

  // Assert the slot button exists within 5 seconds — it may have been taken
  // by another user between the search and the book call.
  const slotButtonFound = await slotButton
    .waitFor({ state: 'visible', timeout: 5_000 })
    .then(() => true)
    .catch(() => false);

  if (!slotButtonFound) {
    throw new BookingError('Slot no longer available: ' + slot.time);
  }

  await slotButton.click();

  // -------------------------------------------------------------------------
  // Step 2 — wait for the booking confirmation/detail screen
  // -------------------------------------------------------------------------

  // After clicking a slot Resy renders a confirmation / detail panel.
  // We wait for a "Reserve" or "Confirm" button which signals the panel is ready.
  //
  // Fallback chain:
  //   1. selectors.booking.confirmButton — CSS selector when Resy DOM is known
  //   2. getByRole('button', ...) with common confirm-action names
  let confirmButton;
  if (selectors.booking.confirmButton !== '') {
    // Primary: configured CSS selector for the first confirm button
    confirmButton = page.locator(selectors.booking.confirmButton).first();
  } else {
    // Fallback: ARIA role button with text matching reserve / confirm / continue
    confirmButton = page.getByRole('button', { name: /confirm|reserve|continue/i }).first();
  }

  const confirmButtonFound = await confirmButton
    .waitFor({ state: 'visible', timeout: 15_000 })
    .then(() => true)
    .catch(() => false);

  if (!confirmButtonFound) {
    throw new BookingError('Booking confirmation screen did not appear for: ' + slot.time);
  }

  // -------------------------------------------------------------------------
  // Step 3 — click the primary confirm button
  // -------------------------------------------------------------------------

  await confirmButton.click();

  // -------------------------------------------------------------------------
  // Step 4 — click the final confirm button if it appears
  // -------------------------------------------------------------------------

  // Some Resy flows present a second confirmation step (e.g. payment or
  // final "Reserve now" acknowledgement).
  //
  // Fallback chain:
  //   1. selectors.booking.finalConfirmButton — CSS selector when Resy DOM is known
  //   2. No automatic fallback — the second step is optional; absence is fine.
  if (selectors.booking.finalConfirmButton !== '') {
    // Primary: use the configured CSS selector for the final confirm button
    const finalConfirmButton = page.locator(selectors.booking.finalConfirmButton).first();
    const finalFound = await finalConfirmButton
      .waitFor({ state: 'visible', timeout: 5_000 })
      .then(() => true)
      .catch(() => false);

    if (finalFound) {
      await finalConfirmButton.click();
    }
    // Not found is acceptable — many flows skip this step.
  } else {
    // Fallback: check for a second role-based confirm button that may appear
    // after clicking the first. We use a short timeout to avoid blocking
    // when the flow only has one confirmation step.
    const secondConfirm = page
      .getByRole('button', { name: /confirm|reserve|continue/i })
      .first();
    const secondFound = await secondConfirm
      .waitFor({ state: 'visible', timeout: 3_000 })
      .then(() => true)
      .catch(() => false);

    if (secondFound) {
      await secondConfirm.click();
    }
  }

  // -------------------------------------------------------------------------
  // Step 5 — wait for confirmation code or booking error (up to 15 s)
  // -------------------------------------------------------------------------

  // Fallback chain for the confirmation code element:
  //   1. selectors.booking.confirmationCode — CSS selector when Resy DOM is known
  //   2. Any element containing the text "Confirmation" (Resy always shows this)
  //   3. Any element matching an alphanumeric-code-like pattern (last resort)
  //
  // Fallback chain for the booking error element:
  //   1. selectors.booking.bookingError — CSS selector when Resy DOM is known
  //   2. Any element with role="alert" or aria-live containing error text

  const codeSelector =
    selectors.booking.confirmationCode !== ''
      ? selectors.booking.confirmationCode          // Primary: configured selector
      : '[data-testid*="confirmation" i], [class*="confirmation" i]'; // Fallback: data/class hint

  const errorSelector =
    selectors.booking.bookingError !== ''
      ? selectors.booking.bookingError              // Primary: configured selector
      : '[role="alert"], [aria-live="assertive"], [class*="error" i]'; // Fallback: ARIA patterns

  // Race the two outcomes: success (confirmation code) vs failure (error message)
  type Outcome = { kind: 'code'; text: string } | { kind: 'error'; text: string } | { kind: 'timeout' };

  const outcome = await Promise.race<Outcome>([
    // Outcome A: confirmation code element appears
    page
      .waitForSelector(codeSelector, { timeout: 15_000 })
      .then(async (el) => {
        const text = el ? (await el.textContent()) ?? '' : '';
        return { kind: 'code' as const, text: text.trim() };
      })
      .catch(async () => {
        // Secondary fallback: look for any element that contains "Confirmation"
        // as a word — Resy's success screen reliably includes this heading.
        const fallbackEl = await page
          .waitForSelector(':text("Confirmation")', { timeout: 2_000 })
          .catch(() => null);
        if (fallbackEl) {
          const text = (await fallbackEl.textContent()) ?? '';
          return { kind: 'code' as const, text: text.trim() };
        }
        return { kind: 'timeout' as const };
      }),

    // Outcome B: booking error message appears
    page
      .waitForSelector(errorSelector, { timeout: 15_000 })
      .then(async (el) => {
        const text = el ? (await el.textContent()) ?? '' : '';
        return { kind: 'error' as const, text: text.trim() };
      })
      .catch(() => ({ kind: 'timeout' as const })),
  ]);

  // -------------------------------------------------------------------------
  // Step 6 — handle error outcome
  // -------------------------------------------------------------------------

  if (outcome.kind === 'error') {
    const errorText = outcome.text !== '' ? outcome.text : 'unknown error';
    throw new BookingError('Booking failed: ' + errorText);
  }

  // -------------------------------------------------------------------------
  // Step 7 — scrape confirmation details
  // -------------------------------------------------------------------------

  // --- restaurant name ---
  // Fallback chain:
  //   1. Page <h1> text (Resy always shows the restaurant name as the page heading)
  //   2. Placeholder derived from the page URL
  let restaurantName = 'Unknown Restaurant';
  try {
    const h1 = page.locator('h1').first();
    const h1Visible = await h1
      .waitFor({ state: 'visible', timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    if (h1Visible) {
      const text = (await h1.innerText()).trim();
      if (text.length > 0) {
        restaurantName = text;
      }
    }
  } catch {
    // Non-critical — placeholder is acceptable.
  }

  // --- confirmation code ---
  // Extract a code-like substring from the confirmation element text.
  // Resy confirmation codes are typically alphanumeric strings.
  //
  // Fallback: if we cannot extract a structured code, leave confirmationCode
  // undefined so the caller can decide how to handle it.
  let confirmationCode: string | undefined;
  if (outcome.kind === 'code' && outcome.text.length > 0) {
    // Try to extract a standalone alphanumeric token (3–12 characters) that
    // looks like a booking reference code from within a longer sentence.
    const codeMatch = outcome.text.match(/\b([A-Z0-9]{3,12})\b/);
    if (codeMatch) {
      confirmationCode = codeMatch[1];
    } else {
      // Use the full text as the code if it is short enough to be a reference
      const stripped = outcome.text.replace(/\s+/g, ' ').trim();
      confirmationCode = stripped.length <= 50 ? stripped : undefined;
    }
  }

  // If the selector-based approach did not yield a code, attempt a targeted
  // scrape of elements commonly used for booking references.
  if (confirmationCode === undefined) {
    try {
      // Look for text near "Confirmation #", "Booking ref", or similar labels
      const refEl = page
        .locator('[data-testid*="code" i], [class*="code" i], [class*="reference" i]')
        .first();
      const refVisible = await refEl
        .waitFor({ state: 'visible', timeout: 2_000 })
        .then(() => true)
        .catch(() => false);
      if (refVisible) {
        const refText = (await refEl.textContent()) ?? '';
        const codeMatch2 = refText.match(/\b([A-Z0-9]{3,12})\b/);
        if (codeMatch2) {
          confirmationCode = codeMatch2[1];
        }
      }
    } catch {
      // Best-effort — confirmationCode remains undefined.
    }
  }

  // --- reservation id ---
  // Prefer a scrapable id; generate a timestamp-based fallback so the field
  // is always populated for downstream use.
  const id = confirmationCode ?? `resy-${Date.now()}`;

  // --- date ---
  // Attempt to scrape the date from the page; fall back to today's ISO string.
  let reservationDate = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  try {
    // Look for an element containing a date in YYYY-MM-DD or common display format.
    const dateEl = page
      .locator('[data-testid*="date" i], [class*="date" i], time')
      .first();
    const dateVisible = await dateEl
      .waitFor({ state: 'visible', timeout: 3_000 })
      .then(() => true)
      .catch(() => false);
    if (dateVisible) {
      const dateText = ((await dateEl.getAttribute('datetime')) ?? (await dateEl.textContent()) ?? '').trim();
      const isoMatch = dateText.match(/\d{4}-\d{2}-\d{2}/);
      if (isoMatch) {
        reservationDate = isoMatch[0];
      }
    }
  } catch {
    // Use the fallback date.
  }

  // -------------------------------------------------------------------------
  // Return the completed Reservation
  // -------------------------------------------------------------------------

  const reservation: Reservation = {
    id,
    restaurant: restaurantName,
    date: reservationDate,
    time: slot.time,
    partySize: slot.partySize,
    confirmationCode,
  };

  return reservation;
}

// ---------------------------------------------------------------------------
// getPreferredSlot
// ---------------------------------------------------------------------------

/**
 * Return the slot whose time is closest to `preference`.
 *
 * - Returns undefined when slots is empty.
 * - Parses `preference` using parseTimeString from utils/date.
 * - Uses a shared reference date so all comparisons are consistent.
 */
export function getPreferredSlot(slots: Slot[], preference: string): Slot | undefined {
  if (slots.length === 0) {
    return undefined;
  }

  // Parse the preference time into a comparable timestamp.
  // We use a single reference date (now) for all comparisons so that slot
  // times that cross midnight are still handled consistently.
  const referenceDate = new Date();

  let preferenceMs: number;
  try {
    preferenceMs = parseTimeString(preference, referenceDate).getTime();
  } catch {
    // If the preference string cannot be parsed, return the first slot rather
    // than throwing — the caller always gets a slot back when slots is non-empty.
    return slots[0];
  }

  let bestSlot: Slot | undefined;
  let bestDelta = Infinity;

  for (const slot of slots) {
    let slotMs: number;
    try {
      slotMs = parseTimeString(slot.time, referenceDate).getTime();
    } catch {
      // Skip slots with unparseable time strings.
      continue;
    }

    const delta = Math.abs(slotMs - preferenceMs);
    if (delta < bestDelta) {
      bestDelta = delta;
      bestSlot = slot;
    }
  }

  // If every slot had an unparseable time, fall back to the first element.
  return bestSlot ?? slots[0];
}
