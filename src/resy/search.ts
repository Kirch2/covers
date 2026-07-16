import { type Page } from 'playwright';
import { type Restaurant, type Slot } from '../resy/types.js';
import { selectors } from '../browser/selectors.js';
import { NotFoundError } from '../utils/errors.js';
import { parseTimeString } from '../utils/date.js';

// ---------------------------------------------------------------------------
// findRestaurant
// ---------------------------------------------------------------------------

/**
 * Search Resy for a restaurant by name.
 *
 * Navigation strategy:
 *   1. Go to https://resy.com
 *   2. Locate the search input (prefer the configured selector, fall back to
 *      placeholder / role-based locators so the code survives minor DOM changes).
 *   3. Type the restaurant name and wait for autocomplete results to appear.
 *   4. Click the first result and wait for the SPA navigation to settle.
 *   5. Derive the Restaurant object from the final URL and page content.
 *
 * Throws NotFoundError when no autocomplete results appear.
 */
/** Normalised key used to look up venues in the cache. */
export function venueKey(name: string): string {
  return name.toLowerCase().trim();
}

export async function findRestaurant(
  page: Page,
  name: string,
  city = 'new-york-ny',
  cachedUrl?: string,
): Promise<Restaurant> {
  // Fast path: if we already know the venue URL, navigate directly to it and
  // skip the search/autocomplete flow entirely.
  if (cachedUrl !== undefined && cachedUrl !== '') {
    const targetUrl = new URL(cachedUrl);
    // Strip any stale date/seats params — getAvailableSlots adds them.
    targetUrl.searchParams.delete('date');
    targetUrl.searchParams.delete('seats');
    await page.goto(targetUrl.toString(), { waitUntil: 'domcontentloaded' });

    let displayName = name;
    try {
      const h1 = page.locator('h1').first();
      const h1Visible = await h1.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true).catch(() => false);
      if (h1Visible) {
        const text = (await h1.innerText()).trim();
        if (text.length > 0) displayName = text;
      }
    } catch { /* use typed name */ }

    return { id: venueKey(name), name: displayName, url: page.url() };
  }

  // Navigate to the city page so autocomplete results are scoped to that city
  // and the resulting venue URL contains the correct city slug.
  const startUrl = `https://resy.com/cities/${city}`;
  await page.goto(startUrl, { waitUntil: 'domcontentloaded' });

  // --- locate the search input ---
  // Fallback chain:
  //   1. selectors.search.searchInput (CSS selector, filled in when Resy's DOM is known)
  //   2. page.getByPlaceholder(/search/i) — most likely to match the Resy search box
  //   3. page.getByRole('searchbox')      — ARIA role fallback
  let searchInput;
  if (selectors.search.searchInput !== '') {
    searchInput = page.locator(selectors.search.searchInput);
  } else {
    // Try placeholder first; if that returns nothing at action-time Playwright
    // will throw, so we chain a role-based locator as the real safety net below.
    searchInput = page.getByPlaceholder(/search/i).first();
  }

  await searchInput.waitFor({ state: 'visible', timeout: 15_000 }).catch(async () => {
    // Placeholder-based locator found nothing — fall back to ARIA searchbox role.
    searchInput = page.getByRole('searchbox').first();
    await searchInput.waitFor({ state: 'visible', timeout: 10_000 });
  });

  await searchInput.click();
  // Type character-by-character to reliably trigger React's autocomplete handler.
  await searchInput.pressSequentially(name, { delay: 80 });

  // --- wait for autocomplete results ---
  // Fallback chain:
  //   1. selectors.search.searchResult (CSS selector when Resy's DOM is known)
  //   2. Any [role="option"] element that appears after typing
  let firstResult;
  if (selectors.search.searchResult !== '') {
    firstResult = page.locator(selectors.search.searchResult).first();
  } else {
    firstResult = page.locator('[role="option"]').first();
  }

  const appeared = await firstResult
    .waitFor({ state: 'visible', timeout: 10_000 })
    .then(() => true)
    .catch(() => false);

  if (!appeared) {
    // Fallback: any <li> inside a listbox
    firstResult = page.locator('ul[role="listbox"] li, ul li').first();
    const liAppeared = await firstResult
      .waitFor({ state: 'visible', timeout: 5_000 })
      .then(() => true)
      .catch(() => false);

    if (!liAppeared) {
      throw new NotFoundError(`Restaurant "${name}" not found on Resy`);
    }
  }

  // Give React a moment to finish rendering all autocomplete options before clicking.
  await page.waitForTimeout(500);
  await firstResult.click();

  // Wait for the SPA route to settle (network idle or URL change away from /)
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle').catch(() => {
    // networkidle can time out on SPAs with long-poll connections — that is fine,
    // domcontentloaded above is the meaningful signal.
  });

  const url = page.url();

  // Verify we landed on a venue page, not a search results page.
  // Resy venue URLs follow: https://resy.com/cities/<city>/venues/<slug>
  if (!url.includes('/venues/')) {
    throw new NotFoundError(
      `Restaurant "${name}" not found — landed on ${url} instead of a venue page`,
    );
  }

  // --- extract id from URL ---
  // Resy URLs follow the pattern: https://resy.com/cities/<city>/venues/<slug>
  // We use the last path segment as the stable identifier.
  const slug = extractSlugFromUrl(url);

  // --- extract the restaurant's display name from the page ---
  // Prefer the visible h1; fall back to the name we typed so the field is never empty.
  let displayName = name;
  try {
    const h1 = page.locator('h1').first();
    const h1Visible = await h1
      .waitFor({ state: 'visible', timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    if (h1Visible) {
      const text = (await h1.innerText()).trim();
      if (text.length > 0) {
        displayName = text;
      }
    }
  } catch {
    // Non-critical — use the typed name as the fallback.
  }

  return {
    id: slug,
    name: displayName,
    url,
  };
}

/** Extract the last meaningful path segment from a Resy URL to use as the id. */
function extractSlugFromUrl(url: string): string {
  try {
    const pathname = new URL(url).pathname;
    // Strip trailing slash, then take the last segment
    const parts = pathname.replace(/\/$/, '').split('/').filter(Boolean);
    return parts[parts.length - 1] ?? url;
  } catch {
    return url;
  }
}

// ---------------------------------------------------------------------------
// getAvailableSlots
// ---------------------------------------------------------------------------

/**
 * Navigate to a restaurant page, select the requested date and party size,
 * then scrape all visible slot buttons.
 *
 * Returns an empty array when no slots are available — does not throw.
 *
 * @param date  - ISO date string in "YYYY-MM-DD" format
 */
export async function getAvailableSlots(
  page: Page,
  restaurant: Restaurant,
  date: string,
  partySize: number,
): Promise<Slot[]> {
  // Build the restaurant URL with date and seats baked in as query params.
  // Resy reads ?date=YYYY-MM-DD&seats=N on page load, so this is more reliable
  // than interacting with the date-strip / party-size picker after navigation.
  const targetUrl = new URL(restaurant.url);
  targetUrl.searchParams.set('date', date);
  targetUrl.searchParams.set('seats', String(partySize));

  await page.goto(targetUrl.toString(), { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {
    // Acceptable timeout on SPAs with long-poll connections.
  });

  // --- wait for slot buttons to appear (or for a no-availability message) ---
  const slots = await scrapeSlots(page, partySize);

  return slots;
}

/**
 * Set the date picker to the requested date.
 *
 * Fallback chain:
 *   1. selectors.search.datePicker (CSS selector when Resy's DOM is known)
 *   2. An <input type="date"> element
 *   3. A button or element containing the current date text — click it to open
 *      a calendar, then type the new date.
 */
async function selectDate(page: Page, date: string): Promise<void> {
  // selectors.search.datePicker is a CSS selector filled in once Resy's live DOM
  // is inspected; while it is empty we fall through to generic strategies.
  if (selectors.search.datePicker !== '') {
    const picker = page.locator(selectors.search.datePicker).first();
    await picker.waitFor({ state: 'visible', timeout: 10_000 });
    // Try fill first (works for <input type="date">), then click+type for
    // custom date-picker widgets that intercept keyboard input.
    try {
      await picker.fill(date);
    } catch {
      await picker.click();
      await picker.type(date);
    }
    return;
  }

  // Fallback 1: native <input type="date">
  const dateInput = page.locator('input[type="date"]').first();
  const hasDateInput = await dateInput
    .waitFor({ state: 'visible', timeout: 5_000 })
    .then(() => true)
    .catch(() => false);

  if (hasDateInput) {
    await dateInput.fill(date);
    return;
  }

  // Fallback 2: look for a labelled date control by ARIA or common class names
  // and attempt a fill; if that fails, click to open the calendar and type.
  const ariaDatePicker = page
    .locator('[aria-label*="date" i], [data-testid*="date" i], button[class*="date" i]')
    .first();

  const hasAria = await ariaDatePicker
    .waitFor({ state: 'visible', timeout: 5_000 })
    .then(() => true)
    .catch(() => false);

  if (hasAria) {
    try {
      await ariaDatePicker.fill(date);
    } catch {
      await ariaDatePicker.click();
      // After opening a calendar picker, look for an input that became visible
      const calendarInput = page.locator('input[type="date"], input[placeholder*="date" i]').first();
      await calendarInput
        .waitFor({ state: 'visible', timeout: 5_000 })
        .catch(() => undefined);
      await calendarInput.fill(date).catch(() => undefined);
    }
  }
  // If no date picker is found we proceed — the restaurant page may already
  // show the default date's slots and the date cannot be changed via UI at
  // this URL (some Resy pages embed the date in the query string instead).
}

/**
 * Set the party size control to the requested value.
 *
 * Fallback chain:
 *   1. selectors.search.partySizeSelect (CSS selector when Resy's DOM is known)
 *   2. A <select> element whose options contain party-size numbers
 *   3. Increment/decrement buttons labelled "+" / "guests" patterns
 */
async function selectPartySize(page: Page, partySize: number): Promise<void> {
  // selectors.search.partySizeSelect is a CSS selector set once Resy's live DOM
  // is inspected; while it is empty we fall through to generic strategies.
  if (selectors.search.partySizeSelect !== '') {
    const select = page.locator(selectors.search.partySizeSelect).first();
    await select.waitFor({ state: 'visible', timeout: 10_000 });
    try {
      await select.selectOption({ value: String(partySize) });
    } catch {
      await select.selectOption({ label: String(partySize) });
    }
    return;
  }

  // Fallback 1: native <select> that contains a matching option
  const selectEl = page
    .locator('select[aria-label*="guest" i], select[aria-label*="party" i], select[name*="party" i], select[name*="guest" i]')
    .first();

  const hasSelect = await selectEl
    .waitFor({ state: 'visible', timeout: 5_000 })
    .then(() => true)
    .catch(() => false);

  if (hasSelect) {
    await selectEl.selectOption({ value: String(partySize) }).catch(async () => {
      await selectEl.selectOption({ label: String(partySize) });
    });
    return;
  }

  // Fallback 2: stepper buttons (+/-) — click "+" until the displayed count
  // matches partySize or we exceed a reasonable maximum.
  const plusButton = page
    .locator('button[aria-label*="add" i], button[aria-label*="increase" i], button[aria-label*="plus" i]')
    .first();

  const hasStepper = await plusButton
    .waitFor({ state: 'visible', timeout: 5_000 })
    .then(() => true)
    .catch(() => false);

  if (hasStepper) {
    // Read the current party size displayed near the stepper if possible
    const stepperValueEl = page
      .locator('[aria-label*="guest" i], [data-testid*="party" i]')
      .first();
    let current = 2; // Resy defaults to 2
    try {
      const txt = (await stepperValueEl.innerText({ timeout: 2_000 })).trim();
      const parsed = parseInt(txt, 10);
      if (!isNaN(parsed)) current = parsed;
    } catch {
      // Use the 2-guest default assumption.
    }

    const maxClicks = 20;
    let clicks = 0;
    while (current < partySize && clicks < maxClicks) {
      await plusButton.click();
      current++;
      clicks++;
    }
  }
  // If nothing matched, proceed with whatever the page currently shows.
}

/**
 * Wait for slot buttons to appear and scrape their details.
 *
 * Fallback chain:
 *   1. selectors.search.slotButton (CSS selector when Resy's DOM is known)
 *   2. Buttons whose visible text matches a time pattern ("7:30 PM", "19:30")
 *   3. Elements with data attributes commonly used by booking widgets
 *
 * Returns an empty array when there are no available slots.
 */
async function scrapeSlots(page: Page, partySize: number): Promise<Slot[]> {
  // Allow up to 15 s for slots or a no-availability message to appear.
  // This handles Resy's SPA rendering delay after changing date/party size.
  const TIME_PATTERN = /\d{1,2}:\d{2}\s*(AM|PM)/i;

  // selectors.search.slotButton is filled in once Resy's live DOM is inspected;
  // while it is empty we fall through to time-text pattern matching.
  let slotLocator;
  if (selectors.search.slotButton !== '') {
    slotLocator = page.locator(selectors.search.slotButton);
  } else {
    // Match buttons whose trimmed text looks like a time ("7:30 PM", "7:30PM")
    slotLocator = page.locator('button').filter({ hasText: /\d{1,2}:\d{2}\s*(AM|PM)/i });
  }

  const appeared = await slotLocator
    .first()
    .waitFor({ state: 'visible', timeout: 15_000 })
    .then(() => true)
    .catch(() => false);

  if (!appeared) {
    // No slots visible — return empty array without throwing.
    return [];
  }

  const slotElements = await slotLocator.all();

  const slots: Slot[] = [];

  for (const el of slotElements) {
    try {
      const rawText = (await el.innerText()).trim();

      // Only process elements whose text actually looks like a time
      if (!TIME_PATTERN.test(rawText) && selectors.search.slotButton === '') {
        continue;
      }

      const time = normaliseTimeText(rawText);

      // --- token: prefer data-testid (real Resy booking token), then fallbacks ---
      // Real Resy slot buttons use data-testid="reservation-button-rgs://resy/..."
      // The rgs:// URI is the booking token passed to the booking flow.
      let token = await el.getAttribute('data-testid').catch(() => null);
      if (token?.startsWith('reservation-button-')) {
        token = token.slice('reservation-button-'.length);
      } else {
        token = await el.getAttribute('data-token').catch(() => null);
        if (!token) {
          const parentLink = el.locator('xpath=ancestor::a').first();
          token = await parentLink.getAttribute('href').catch(() => null);
        }
        if (!token) {
          token = `${time.replace(/\s+/g, '-').toLowerCase()}-${partySize}pax`;
        }
      }

      // --- tableType: look for sibling or nearby text describing the seating type ---
      // Resy typically shows "Indoor", "Bar", "Outdoor", etc. near the slot button.
      // We check the button's own text, its parent container, and then default.
      const tableType = await extractTableType(el, rawText);

      slots.push({
        time,
        partySize,
        tableType,
        token,
      });
    } catch {
      // Skip malformed slot elements — do not abort the whole scrape.
    }
  }

  return slots;
}

/**
 * Normalise a raw time button text to a consistent "H:MM AM/PM" format.
 * Passes through strings that already match; otherwise returns as-is.
 */
function normaliseTimeText(raw: string): string {
  // Extract just the time portion in case surrounding text is included
  const match = raw.match(/\d{1,2}:\d{2}\s*(?:AM|PM)/i);
  if (match) {
    // Normalise spacing between time and meridiem ("7:30PM" → "7:30 PM")
    return match[0].replace(/(\d)(AM|PM)/i, '$1 $2').toUpperCase();
  }
  return raw;
}

/**
 * Attempt to extract a seating type label from the slot button's context.
 *
 * Strategy:
 *   1. Check the button's own text for known keywords.
 *   2. Check the closest parent container (up to 3 levels) for those keywords.
 *   3. Default to "Standard".
 */
async function extractTableType(el: ReturnType<Page['locator']>, buttonText: string): Promise<string> {
  const KNOWN_TYPES = ['indoor', 'outdoor', 'bar', 'patio', 'rooftop', 'counter', 'lounge', 'terrace'];

  const lowerText = buttonText.toLowerCase();
  for (const t of KNOWN_TYPES) {
    if (lowerText.includes(t)) {
      return capitalise(t);
    }
  }

  // Check parent containers (up to 3 levels)
  for (let depth = 1; depth <= 3; depth++) {
    const xpath = `xpath=${'ancestor::*[' + depth + ']'}`;
    try {
      const parent = el.locator(xpath).first();
      const parentText = (await parent.innerText({ timeout: 1_000 })).toLowerCase();
      for (const t of KNOWN_TYPES) {
        if (parentText.includes(t)) {
          return capitalise(t);
        }
      }
    } catch {
      break;
    }
  }

  return 'Standard';
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---------------------------------------------------------------------------
// filterSlotsByTime
// ---------------------------------------------------------------------------

/**
 * Return slots whose time falls within `windowMinutes` of the `preference`
 * time string, sorted from closest to farthest.
 *
 * @param slots         - Array of Slot objects to filter
 * @param preference    - Human-readable time string e.g. "7:30 PM"
 * @param windowMinutes - Half-window in minutes around the preference (default 60)
 */
export function filterSlotsByTime(slots: Slot[], preference: string, windowMinutes = 60): Slot[] {
  // parseTimeString uses a shared reference date so comparisons are consistent
  const referenceDate = new Date();
  const preferenceDate = parseTimeString(preference, referenceDate);
  const preferenceMs = preferenceDate.getTime();
  const windowMs = windowMinutes * 60 * 1_000;

  const withDelta: Array<{ slot: Slot; delta: number }> = [];

  for (const slot of slots) {
    let slotDate: Date;
    try {
      slotDate = parseTimeString(slot.time, referenceDate);
    } catch {
      // Unparseable time — exclude from filtered results.
      continue;
    }

    const delta = Math.abs(slotDate.getTime() - preferenceMs);
    if (delta <= windowMs) {
      withDelta.push({ slot, delta });
    }
  }

  // Sort by proximity to the preference time (closest first)
  withDelta.sort((a, b) => a.delta - b.delta);

  return withDelta.map(({ slot }) => slot);
}
