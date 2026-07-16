# resy-cli — Project Plan

A local TypeScript CLI tool for interacting with Resy.com via Playwright browser automation. No cloud infrastructure. Runs on your machine.

---

## Goals

- Authenticate with a Resy account
- Search for available reservations by restaurant, date, party size, and time preference
- Book a reservation
- List upcoming reservations
- Cancel a reservation
- Watch for availability and auto-book when a slot opens

---

## Tech Stack

| Role | Library |
|------|---------|
| Language | TypeScript 5.x |
| Browser automation | Playwright |
| CLI framework | Commander.js |
| Interactive prompts | @inquirer/prompts |
| Terminal output | chalk, ora |
| Schema/validation | zod |
| Config persistence | dotenv + JSON file (`~/.resy-cli/config.json`) |
| Date handling | date-fns + date-fns-tz |
| Testing | Vitest |
| Runtime | Node.js 20+ |

---

## Project Structure

```
resy-cli/
├── src/
│   ├── index.ts                  # CLI entry point, registers all commands
│   ├── commands/
│   │   ├── login.ts              # `resy login`
│   │   ├── search.ts             # `resy search`
│   │   ├── book.ts               # `resy book`
│   │   ├── list.ts               # `resy list`
│   │   ├── cancel.ts             # `resy cancel`
│   │   └── watch.ts              # `resy watch`
│   ├── browser/
│   │   ├── session.ts            # Launch/close browser, expose page
│   │   └── selectors.ts          # All Resy DOM selectors in one place
│   ├── resy/
│   │   ├── auth.ts               # Login flow (navigate, fill, submit, persist session)
│   │   ├── search.ts             # Search restaurant + available slots
│   │   ├── book.ts               # Select slot, fill details, confirm booking
│   │   ├── list.ts               # Scrape upcoming reservations page
│   │   ├── cancel.ts             # Cancel a reservation by ID or selection
│   │   └── types.ts              # Shared TypeScript types (Restaurant, Slot, Reservation, etc.)
│   ├── config/
│   │   └── index.ts              # Read/write ~/.resy-cli/config.json, load .env
│   └── utils/
│       ├── date.ts               # Date parsing, formatting, timezone helpers
│       ├── display.ts            # Tables, spinners, colored output helpers
│       └── errors.ts             # Typed error classes, user-friendly error messages
├── tests/
│   ├── unit/
│   │   ├── date.test.ts
│   │   ├── config.test.ts
│   │   └── getPreferredSlot.test.ts
│   └── e2e/                      # Playwright e2e tests (optional, requires credentials)
│       └── login.test.ts
├── .env.example
├── package.json
├── tsconfig.json
├── vitest.config.ts
└── PLAN.md
```

---

## CLI Interface

```bash
# Authenticate (prompts for email/password, saves session)
resy login

# Search for open slots
resy search --restaurant "Raoul's" --date 2026-03-20 --party 2
resy search --restaurant "Raoul's" --date 2026-03-20 --party 2 --time "7:00 PM"

# Book a reservation (interactive picker if no --slot flag)
resy book --restaurant "Raoul's" --date 2026-03-20 --party 2
resy book --restaurant "Raoul's" --date 2026-03-20 --party 2 --slot "7:30 PM"

# List upcoming reservations
resy list

# Cancel a reservation (interactive picker)
resy cancel

# Watch for a slot and auto-book when available
resy watch --restaurant "Raoul's" --date 2026-03-20 --party 2 --time "7:00 PM" --interval 60
```

---

## Shared Types (`src/resy/types.ts`)

```typescript
interface Restaurant {
  id: string;
  name: string;
  url: string;
  neighborhood?: string;
  cuisine?: string;
}

interface Slot {
  time: string;         // "7:30 PM"
  partySize: number;
  tableType: string;    // "Indoor", "Bar", etc.
  token: string;        // Resy booking token
}

interface Reservation {
  id: string;
  restaurant: string;
  date: string;
  time: string;
  partySize: number;
  confirmationCode?: string;
}

interface Config {
  email?: string;
  defaultPartySize?: number;
  defaultTimePreference?: string;  // "7:00 PM"
  timezone?: string;               // "America/New_York"
}
```

---

## Config File (`~/.resy-cli/config.json`)

Persisted between runs. Stores credentials (or session cookies), preferences.

```json
{
  "email": "user@example.com",
  "defaultPartySize": 2,
  "defaultTimePreference": "7:30 PM",
  "timezone": "America/New_York",
  "sessionCookies": []
}
```

---

## Environment Variables (`.env`)

```
RESY_EMAIL=
RESY_PASSWORD=
HEADLESS=true          # false to watch the browser
DEFAULT_PARTY_SIZE=2
TIMEZONE=America/New_York
```

---

## Error Handling Strategy

- All Playwright operations wrapped in try/catch with typed `ResyError` subclasses
- Errors surface as user-readable messages (not stack traces) via `chalk.red()`
- `--debug` flag on any command prints full stack trace
- Non-zero exit codes on failure so scripts can detect errors

---

## Implementation Tasks

Each task below is self-contained and can be handed to an agent independently. Tasks are ordered by dependency — complete them top to bottom.

---

### Task 1 — Project Scaffolding
**What:** Initialize the project with all config files. No logic, just structure.

**Deliverables:**
- `package.json` with all dependencies listed above (do not install yet — just define)
- `tsconfig.json` — strict mode, `"module": "NodeNext"`, `"outDir": "dist"`, `"rootDir": "src"`
- `vitest.config.ts` — basic config pointing at `tests/`
- `.env.example` — all vars listed above with blank values and comments
- `.gitignore` — node_modules, dist, .env, `~/.resy-cli/`
- All directories in the project structure created with `.gitkeep` files
- `src/index.ts` stub that just prints `"resy-cli"` and exits

**No business logic. No installs. Just files.**

---

### Task 2 — Config Module
**What:** Build `src/config/index.ts` — reads/writes `~/.resy-cli/config.json`, merges `.env`.

**Inputs:** Task 1 complete (project structure exists)

**Deliverables:**
- `src/config/index.ts`:
  - `loadConfig(): Config` — reads `~/.resy-cli/config.json` if it exists, merges with `.env` values, returns typed `Config` object
  - `saveConfig(config: Config): void` — writes to `~/.resy-cli/config.json`, creates dir if missing
  - `clearConfig(): void` — deletes the config file (for logout)
- `src/resy/types.ts` — `Config` interface and all shared types (Restaurant, Slot, Reservation)
- Unit tests in `tests/unit/config.test.ts` — test load/save/clear with temp directory

---

### Task 3 — Browser Session Manager
**What:** Build `src/browser/session.ts` — manages Playwright browser lifecycle.

**Inputs:** Task 1 complete

**Deliverables:**
- `src/browser/session.ts`:
  - `launchBrowser(headless?: boolean): Promise<{ browser, page }>` — launches Chromium via Playwright
  - `closeBrowser(browser): Promise<void>`
  - `saveSession(page, config): Promise<void>` — extracts cookies from page, saves to config
  - `restoreSession(page, config): Promise<void>` — injects saved cookies into page
  - `isLoggedIn(page): Promise<boolean>` — checks for auth indicator on resy.com
- `src/browser/selectors.ts` — empty object stubs for all selector categories (auth, search, booking, reservations) — filled in by later tasks
- Uses `HEADLESS` env var to control visibility

---

### Task 4 — Date & Display Utilities
**What:** Build `src/utils/date.ts`, `src/utils/display.ts`, `src/utils/errors.ts`.

**Inputs:** Task 1 complete

**Deliverables:**
- `src/utils/date.ts`:
  - `formatDateForResy(date: Date): string` — formats to `YYYY-MM-DD`
  - `parseTimeString(time: string): Date` — parses "7:30 PM" into a Date
  - `isWeekend(date: Date): boolean`
  - `addDays(date: Date, n: number): Date`
  - All functions are timezone-aware using `date-fns-tz` and a configurable `TIMEZONE`
- `src/utils/display.ts`:
  - `printSlots(slots: Slot[]): void` — chalk-colored table of available times
  - `printReservations(reservations: Reservation[]): void` — formatted table
  - `spinner(text: string): Ora` — returns started ora spinner
  - `success(msg: string): void`, `error(msg: string): void`, `info(msg: string): void`
- `src/utils/errors.ts`:
  - `ResyError` base class
  - `AuthError`, `NotFoundError`, `BookingError`, `NetworkError` subclasses
  - `handleError(e: unknown, debug: boolean): never` — formats and exits
- Unit tests in `tests/unit/date.test.ts` — cover formatting, parsing, edge cases (DST, midnight)

---

### Task 5 — Auth Module
**What:** Build `src/resy/auth.ts` — the Playwright login flow against resy.com.

**Inputs:** Tasks 2, 3 complete

**Deliverables:**
- `src/resy/auth.ts`:
  - `login(page, email, password): Promise<void>` — navigates to resy.com, finds login, fills credentials, submits, waits for success indicator, throws `AuthError` on failure
  - `logout(page, config): Promise<void>` — clears session cookies and config
- Update `src/browser/selectors.ts` with all auth-related selectors used
- The function must handle: modal-based login, possible captcha presence (detect and throw, don't solve), wrong password error message
- No CLI wiring in this task — pure Playwright logic only

---

### Task 6 — `login` Command
**What:** Wire `src/commands/login.ts` using the auth module.

**Inputs:** Tasks 2, 3, 4, 5 complete

**Deliverables:**
- `src/commands/login.ts`:
  - If email/password in config or env, use them
  - Otherwise, use `@inquirer/prompts` to prompt interactively (password field masked)
  - Launch browser (non-headless so user can see), run `login()`, save session cookies, close browser
  - Print success/failure with chalk
- Update `src/index.ts` to register `resy login` via Commander.js
- Includes `--debug` flag passthrough

---

### Task 7 — Search Module
**What:** Build `src/resy/search.ts` — find a restaurant on Resy and return available slots.

**Inputs:** Tasks 2, 3, 4 complete

**Deliverables:**
- `src/resy/search.ts`:
  - `findRestaurant(page, name: string): Promise<Restaurant>` — searches Resy, returns first match
  - `getAvailableSlots(page, restaurant: Restaurant, date: string, partySize: number): Promise<Slot[]>` — navigates to restaurant page, selects date and party size, scrapes all available time slots, returns typed array
  - `filterSlotsByTime(slots: Slot[], preference: string, windowMinutes?: number): Slot[]` — returns slots within N minutes of preferred time
- Update `src/browser/selectors.ts` with all search-related selectors
- Throws `NotFoundError` if restaurant not found, returns empty array if no slots

---

### Task 8 — `search` Command
**What:** Wire `src/commands/search.ts` using the search module.

**Inputs:** Tasks 2, 3, 4, 6, 7 complete

**Deliverables:**
- `src/commands/search.ts`:
  - Accepts `--restaurant`, `--date`, `--party`, `--time` flags
  - Missing flags trigger interactive `@inquirer/prompts` prompts
  - Restores session (if saved), runs search, prints results table via `display.printSlots()`
  - Exits cleanly if no slots found
- Update `src/index.ts` to register `resy search`

---

### Task 9 — Book Module
**What:** Build `src/resy/book.ts` — select a slot and complete a reservation.

**Inputs:** Tasks 3, 4, 7 complete

**Deliverables:**
- `src/resy/book.ts`:
  - `bookSlot(page, slot: Slot): Promise<Reservation>` — clicks the slot button, walks through Resy's booking confirmation flow, submits, scrapes confirmation details, returns `Reservation`
  - `getPreferredSlot(slots: Slot[], preference: string): Slot | undefined` — picks closest slot to preferred time
- Update `src/browser/selectors.ts` with booking flow selectors
- Every click on a required element must assert the element exists first — throw `BookingError` with clear message if not
- Handles: already-booked slot (detect error and throw), payment confirmation screens

---

### Task 10 — `book` Command
**What:** Wire `src/commands/book.ts` using search + book modules.

**Inputs:** Tasks 2, 3, 4, 7, 8, 9 complete

**Deliverables:**
- `src/commands/book.ts`:
  - Accepts same flags as `search` plus `--slot "7:30 PM"` to skip interactive picker
  - Runs search, if `--slot` is set tries to match directly, otherwise presents interactive slot picker via `@inquirer/prompts`
  - Confirms booking details with user before submitting ("Book Raoul's for 2 on March 20 at 7:30 PM? [y/N]")
  - Calls `bookSlot()`, prints confirmation details
- Update `src/index.ts` to register `resy book`

---

### Task 11 — List & Cancel Modules
**What:** Build `src/resy/list.ts` and `src/resy/cancel.ts`.

**Inputs:** Tasks 3, 4 complete

**Deliverables:**
- `src/resy/list.ts`:
  - `getUpcomingReservations(page): Promise<Reservation[]>` — navigates to reservations page, scrapes all upcoming reservations
- `src/resy/cancel.ts`:
  - `cancelReservation(page, reservation: Reservation): Promise<void>` — navigates to reservation, clicks cancel, confirms
- `src/commands/list.ts` — runs `getUpcomingReservations()`, prints table
- `src/commands/cancel.ts` — runs list, presents interactive picker, confirms with user, cancels
- Update `src/index.ts` to register both commands

---

### Task 12 — `watch` Command
**What:** Build `src/commands/watch.ts` — poll for availability and auto-book.

**Inputs:** Tasks 7, 9, 10 complete

**Deliverables:**
- `src/commands/watch.ts`:
  - Accepts same flags as `book` plus `--interval <seconds>` (default: 60)
  - Runs search on interval, prints status each cycle with timestamp
  - When a matching slot is found: optionally confirms with user (unless `--auto` flag set), then books
  - Handles Ctrl+C gracefully — closes browser cleanly
  - Prints total watch time and cycles on exit
- Update `src/index.ts` to register `resy watch`

---

### Task 13 — Unit Tests
**What:** Fill out the test suite for pure logic (no browser required).

**Inputs:** Tasks 2, 4, 7, 9 complete

**Deliverables:**
- `tests/unit/date.test.ts` — full coverage of all date utils including DST edge cases
- `tests/unit/config.test.ts` — load/save/clear, missing file, malformed JSON
- `tests/unit/getPreferredSlot.test.ts` — slot selection logic: exact match, nearest match, no match, empty array
- All tests pass with `npm test`
- Vitest configured to exclude `tests/e2e/`

---

### Task 14 — Polish & README
**What:** Final cleanup pass and user-facing documentation.

**Inputs:** All prior tasks complete

**Deliverables:**
- `README.md`:
  - What it is, requirements (Node 20+, Playwright)
  - Install steps: `npm install`, `npx playwright install chromium`, copy `.env.example`
  - All commands with flags and examples
  - Troubleshooting section (login fails, captcha, session expired)
- `package.json` scripts:
  - `build` — `tsc`
  - `dev` — `tsx src/index.ts`
  - `test` — `vitest run`
  - `lint` — `eslint src/`
  - After build: `npm link` instructions so `resy` works globally
- Ensure `--help` output is clean and complete for all commands
- Add `eslint` + `@typescript-eslint` config

---

## Dependency Map

```
Task 1 (scaffold)
  └── Task 2 (config)
  └── Task 3 (browser session)
  └── Task 4 (utils)
        └── Task 5 (auth module)
              └── Task 6 (login command)
        └── Task 7 (search module)
              └── Task 8 (search command)
              └── Task 9 (book module)
                    └── Task 10 (book command)
                    └── Task 12 (watch command)
        └── Task 11 (list/cancel)
  └── Task 13 (unit tests) — needs 2, 4, 7, 9
  └── Task 14 (polish) — needs all
```

---

## Notes for Agents

- **Resy is a SPA** — use `page.waitForSelector()` not `page.goto()` + immediate scrape. All navigation involves waiting for elements to appear.
- **Selectors live in `src/browser/selectors.ts`** — never hardcode a selector string inline in a module. Always reference it from the selectors file. This makes selector updates a one-file change.
- **No `any` types** — use the types in `src/resy/types.ts`. If a type is missing, add it there.
- **No optional chaining on required elements** — if a button must exist to complete the flow, assert it exists with `expect(el).not.toBeNull()` or throw a typed error.
- **Timezone** — always use `date-fns-tz` with the configured `TIMEZONE`. Never use raw `Date()` math for offsets.
- **Secrets** — never log email, password, or session cookies.
- Each task's deliverables are the complete and final implementation — do not leave stubs or TODOs.
