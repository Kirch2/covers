# covers

A local TypeScript CLI for automating Resy restaurant reservation tasks using Playwright browser automation. Authenticate, search for open slots, book reservations, list upcoming reservations, cancel, or watch for availability and auto-book when a slot opens — all from the terminal, with no cloud infrastructure required.

---

## Requirements

- Node.js 20+
- npm 9+

---

## Install

```bash
git clone https://github.com/Kirch2/covers.git
cd covers
npm install
npx playwright install chromium
cp .env.example .env
# Edit .env with your Resy credentials
```

---

## Build & run

```bash
npm run build
npm link          # makes `covers` available globally

# Or without linking:
node dist/index.js <command>

# Or in dev mode (no build needed):
npm run dev -- <command>
```

---

## Commands

### `login`

Authenticate with Resy and save your session to `~/.covers/config.json`. Prompts for email and password if not set in `.env`.

**Flags:**

| Flag | Description |
|------|-------------|
| `--debug` | Print full stack traces on error |

**Examples:**

```bash
covers login
```

---

### `search`

Search for available reservation slots at a restaurant. Prints a table of available times.

**Flags:**

| Flag | Description |
|------|-------------|
| `-r, --restaurant <name>` | Restaurant name to search |
| `-d, --date <date>` | Date in `YYYY-MM-DD` format |
| `-p, --party <size>` | Party size (number) |
| `-t, --time <time>` | Preferred time, e.g. `"7:30 PM"` — filters results |
| `--debug` | Print full stack traces on error |

**Examples:**

```bash
covers search --restaurant "Raoul's" --date 2026-04-01 --party 2
covers search --restaurant "Raoul's" --date 2026-04-01 --party 2 --time "7:00 PM"
```

---

### `book`

Book a reservation. Runs a search, then lets you pick a slot interactively or skip the picker with `--slot`. Asks for confirmation before submitting.

**Flags:**

| Flag | Description |
|------|-------------|
| `-r, --restaurant <name>` | Restaurant name |
| `-d, --date <date>` | Date in `YYYY-MM-DD` format |
| `-p, --party <size>` | Party size (number) |
| `-t, --time <time>` | Preferred time — pre-filters the interactive picker |
| `-s, --slot <time>` | Exact slot to book, skips interactive picker, e.g. `"7:30 PM"` |
| `--debug` | Print full stack traces on error |

**Examples:**

```bash
covers book --restaurant "Raoul's" --date 2026-04-01 --party 2
covers book --restaurant "Raoul's" --date 2026-04-01 --party 2 --slot "7:30 PM"
```

---

### `list`

List your upcoming Resy reservations in a formatted table.

**Flags:**

| Flag | Description |
|------|-------------|
| `--debug` | Print full stack traces on error |

**Examples:**

```bash
covers list
```

---

### `cancel`

Cancel an upcoming reservation. Fetches your reservations, presents an interactive picker, and asks for confirmation before cancelling.

**Flags:**

| Flag | Description |
|------|-------------|
| `--debug` | Print full stack traces on error |

**Examples:**

```bash
covers cancel
```

---

### `watch`

Poll for availability at an interval and auto-book when a matching slot opens. Prints a status line on each cycle. Handles Ctrl+C cleanly — closes the browser and prints total watch time and cycle count.

**Flags:**

| Flag | Description |
|------|-------------|
| `-r, --restaurant <name>` | Restaurant to watch |
| `-d, --date <date>` | Date in `YYYY-MM-DD` format |
| `-p, --party <size>` | Party size (number) |
| `-t, --time <time>` | Preferred time — filters slots and picks the closest match |
| `-i, --interval <seconds>` | Polling interval in seconds (default: `60`, minimum: `30`) |
| `--auto` | Book immediately without a confirmation prompt when a slot is found |
| `--debug` | Print full stack traces on error |

**Examples:**

```bash
covers watch --restaurant "Raoul's" --date 2026-04-01 --party 2 --time "7:00 PM"
covers watch --restaurant "Raoul's" --date 2026-04-01 --party 2 --time "7:00 PM" --interval 30 --auto
```

---

## MCP server

The package also ships `covers-mcp`, a [Model Context Protocol](https://modelcontextprotocol.io) server (stdio transport) that exposes the core functionality as tools for AI assistants:

| Tool | Description |
|------|-------------|
| `search_slots` | Search available slots at a restaurant (`date` required; `restaurant`, `party_size`, `time` optional) |
| `book_slot` | Book an exact slot (`date` and `slot_time` required) |
| `list_reservations` | List upcoming reservations |
| `login` | Re-authenticate using `RESY_EMAIL` / `RESY_PASSWORD` from the environment (only needed when the saved session expires) |

The server always runs the browser headless and reuses the session saved in `~/.covers/config.json`, so run `covers login` once before using it. If `restaurant` is omitted, tools fall back to `defaultRestaurant` in the config file.

Register it with Claude Code:

```bash
npm run build && npm link   # makes covers-mcp available on PATH
claude mcp add covers -- covers-mcp
```

Or point any MCP client at `node dist/mcp.js`.

---

## Configuration

### `.env`

Copy `.env.example` to `.env` and fill in your credentials:

```
RESY_EMAIL=          # Your Resy account email
RESY_PASSWORD=       # Your Resy account password
HEADLESS=true        # Set to "false" to watch the browser window
DEFAULT_PARTY_SIZE=2 # Default party size when --party is not specified
TIMEZONE=America/New_York  # IANA timezone for all date calculations
```

Credentials in `.env` are used automatically — no interactive prompt needed.

### `~/.covers/config.json`

Persisted between runs. Created on first login. Stores:

- `email` — your Resy email (if saved)
- `defaultRestaurant` — fallback restaurant name (used by the MCP tools when `restaurant` is omitted)
- `defaultPartySize` — falls back to this when `--party` is not given
- `defaultTimePreference` — falls back to this for slot filtering
- `defaultCity` — Resy city slug, e.g. `"new-york-ny"` (default: `"new-york-ny"`)
- `timezone` — IANA timezone string, e.g. `"America/New_York"`
- `sessionCookies` — Playwright session cookies saved after `covers login`; this is what keeps you logged in across runs

To reset everything, delete `~/.covers/config.json` and run `covers login` again.

---

## Troubleshooting

**Login fails immediately**
Set `HEADLESS=false` in `.env` to watch the browser window and see what's happening.

**Captcha detected**
Resy may show a captcha on login. Set `HEADLESS=false`, run `covers login`, and complete the captcha manually in the browser window. The session will be saved automatically after you pass it.

**Session expired**
Saved session cookies have expired. Run `covers login` again to get a fresh session.

**Slot books but no confirmation is shown**
Resy's confirmation page structure may have changed. Check `src/browser/selectors.ts` and update the booking confirmation selectors to match the current DOM.

---

## Development

```bash
# Run a command without building first
npm run dev -- search --restaurant "Raoul's" --date 2026-04-01 --party 2

# Run unit tests (no browser, no credentials needed)
npm test

# Watch mode
npm run test:watch

# Lint
npm run lint

# Build
npm run build

# Build in watch mode
npm run build:watch
```

---

## Project structure

```
src/
├── index.ts                  # CLI entry point, registers all commands
├── mcp.ts                    # covers-mcp MCP server (stdio)
├── commands/
│   ├── shared.ts             # Helpers shared across commands
│   ├── login.ts              # covers login
│   ├── search.ts             # covers search
│   ├── book.ts               # covers book
│   ├── list.ts               # covers list
│   ├── cancel.ts             # covers cancel
│   └── watch.ts              # covers watch
├── browser/
│   ├── session.ts            # Launch/close browser, cookie save/restore
│   └── selectors.ts          # All Resy DOM selectors in one place
├── resy/
│   ├── auth.ts               # Login flow
│   ├── search.ts             # Restaurant search and slot scraping
│   ├── book.ts               # Slot selection and booking flow
│   ├── list.ts               # Upcoming reservations scraper
│   ├── cancel.ts             # Cancellation flow
│   └── types.ts              # Shared TypeScript types
├── config/
│   └── index.ts              # Read/write ~/.covers/config.json
└── utils/
    ├── date.ts               # Date formatting and timezone helpers
    ├── display.ts            # Tables, spinners, colored output
    └── errors.ts             # Typed error classes and error handler
tests/
└── unit/
    ├── date.test.ts
    ├── config.test.ts
    └── getPreferredSlot.test.ts
```
