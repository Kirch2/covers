#!/usr/bin/env node
import 'dotenv/config';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { loadConfig, saveConfig } from './config/index.js';
import { launchBrowser, closeBrowser, restoreSession, saveSession } from './browser/session.js';
import { login } from './resy/auth.js';
import { getAvailableSlots, filterSlotsByTime, resolveVenue } from './resy/search.js';
import { bookSlot } from './resy/book.js';
import { getUpcomingReservations } from './resy/list.js';
import type { Config } from './resy/types.js';
import type { Page } from 'playwright';

const server = new Server(
  { name: 'covers', version: '0.1.0' },
  { capabilities: { tools: {} } },
);

// ---------------------------------------------------------------------------
// Tool definitions
// ---------------------------------------------------------------------------

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'search_slots',
      description: 'Search for available reservation slots at a restaurant on Resy.',
      inputSchema: {
        type: 'object',
        properties: {
          restaurant: { type: 'string', description: 'Restaurant name (uses config default if omitted)' },
          date: { type: 'string', description: 'Date in YYYY-MM-DD format' },
          party_size: { type: 'number', description: 'Number of guests (default: 2)' },
          time: { type: 'string', description: 'Preferred time, e.g. "7:30 PM" — filters results to nearby slots' },
        },
        required: ['date'],
      },
    },
    {
      name: 'book_slot',
      description: 'Book a specific reservation slot at a restaurant on Resy.',
      inputSchema: {
        type: 'object',
        properties: {
          restaurant: { type: 'string', description: 'Restaurant name (uses config default if omitted)' },
          date: { type: 'string', description: 'Date in YYYY-MM-DD format' },
          party_size: { type: 'number', description: 'Number of guests (default: 2)' },
          slot_time: { type: 'string', description: 'Exact slot time to book, e.g. "10:30 PM"' },
        },
        required: ['date', 'slot_time'],
      },
    },
    {
      name: 'list_reservations',
      description: 'List all upcoming Resy reservations for the authenticated account.',
      inputSchema: { type: 'object', properties: {} },
    },
    {
      name: 'login',
      description: 'Authenticate with Resy using credentials from environment variables (RESY_EMAIL / RESY_PASSWORD). Only needed when the saved session has expired.',
      inputSchema: { type: 'object', properties: {} },
    },
  ],
}));

// ---------------------------------------------------------------------------
// Tool execution
// ---------------------------------------------------------------------------

/** Text content payload for a successful tool result. */
function textResult(payload: unknown) {
  return {
    content: [{
      type: 'text' as const,
      text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2),
    }],
  };
}

/** Text content payload for a failed tool result. */
function errorResult(message: string) {
  return { content: [{ type: 'text' as const, text: `Error: ${message}` }], isError: true };
}

/**
 * Run `fn` against a fresh headless page with the saved session restored,
 * closing the browser afterwards regardless of outcome.
 */
async function withPage<T>(config: Config, fn: (page: Page) => Promise<T>): Promise<T> {
  const { browser, page } = await launchBrowser(true); // headless for MCP
  try {
    await restoreSession(page, config);
    return await fn(page);
  } finally {
    await closeBrowser(browser);
  }
}

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  const input = (args ?? {}) as Record<string, unknown>;

  const config = loadConfig();

  try {
    // ── search_slots ────────────────────────────────────────────────────────
    if (name === 'search_slots') {
      const restaurantName = String(input['restaurant'] ?? config.defaultRestaurant ?? '');
      const date = String(input['date']);
      const partySize = Number(input['party_size'] ?? config.defaultPartySize ?? 2);
      const time = input['time'] !== undefined ? String(input['time']) : undefined;
      const city = config.defaultCity ?? 'new-york-ny';

      if (!restaurantName) {
        return errorResult('restaurant name required (or set defaultRestaurant in config)');
      }

      const result = await withPage(config, async (page) => {
        const restaurant = await resolveVenue(page, restaurantName, city, config);
        let slots = await getAvailableSlots(page, restaurant, date, partySize);
        if (time !== undefined && slots.length > 0) {
          const filtered = filterSlotsByTime(slots, time);
          if (filtered.length > 0) slots = filtered;
        }
        return { restaurant: restaurant.name, date, party_size: partySize, slots };
      });

      return textResult(result);
    }

    // ── book_slot ───────────────────────────────────────────────────────────
    if (name === 'book_slot') {
      const restaurantName = String(input['restaurant'] ?? config.defaultRestaurant ?? '');
      const date = String(input['date']);
      const partySize = Number(input['party_size'] ?? config.defaultPartySize ?? 2);
      const slotTime = String(input['slot_time']);
      const city = config.defaultCity ?? 'new-york-ny';

      if (!restaurantName) {
        return errorResult('restaurant name required (or set defaultRestaurant in config)');
      }

      return await withPage(config, async (page) => {
        const restaurant = await resolveVenue(page, restaurantName, city, config);
        const slots = await getAvailableSlots(page, restaurant, date, partySize);
        const target = slots.find(s => s.time.toLowerCase() === slotTime.toLowerCase())
          ?? slots.find(s => s.time.toLowerCase().includes(slotTime.toLowerCase()));

        if (!target) {
          return errorResult(`no slot found matching "${slotTime}". Available: ${slots.map(s => s.time).join(', ') || 'none'}`);
        }

        const reservation = await bookSlot(page, target);
        return textResult(reservation);
      });
    }

    // ── list_reservations ───────────────────────────────────────────────────
    if (name === 'list_reservations') {
      const reservations = await withPage(config, (page) => getUpcomingReservations(page));
      return textResult(reservations);
    }

    // ── login ───────────────────────────────────────────────────────────────
    if (name === 'login') {
      const email = process.env['RESY_EMAIL'];
      const password = process.env['RESY_PASSWORD'];

      if (!email || !password) {
        return errorResult('RESY_EMAIL and RESY_PASSWORD environment variables must be set');
      }

      await withPage(config, async (page) => {
        await login(page, email, password);
        await saveSession(page, config, saveConfig);
      });

      return textResult('Logged in successfully. Session saved.');
    }

    return errorResult(`unknown tool: ${name}`);

  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return errorResult(message);
  }
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

const transport = new StdioServerTransport();
await server.connect(transport);
