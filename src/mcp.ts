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
import { findRestaurant, getAvailableSlots, filterSlotsByTime, venueKey } from './resy/search.js';
import { bookSlot } from './resy/book.js';
import { getUpcomingReservations } from './resy/list.js';
import type { Browser } from 'playwright';

const server = new Server(
  { name: 'resy', version: '0.1.0' },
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

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  const input = (args ?? {}) as Record<string, unknown>;

  const config = loadConfig();

  const withBrowser = async <T>(fn: (browser: Browser) => Promise<T>): Promise<T> => {
    const { browser, page } = await launchBrowser(true); // headless for MCP
    try {
      await restoreSession(page, config);
      return await fn(browser);
    } finally {
      await closeBrowser(browser);
    }
  };

  try {
    // ── search_slots ────────────────────────────────────────────────────────
    if (name === 'search_slots') {
      const restaurantName = String(input['restaurant'] ?? config.defaultRestaurant ?? '');
      const date = String(input['date']);
      const partySize = Number(input['party_size'] ?? config.defaultPartySize ?? 2);
      const time = input['time'] !== undefined ? String(input['time']) : undefined;
      const city = config.defaultCity ?? 'new-york-ny';

      if (!restaurantName) {
        return { content: [{ type: 'text', text: 'Error: restaurant name required (or set defaultRestaurant in config)' }], isError: true };
      }

      const slots = await withBrowser(async (_browser) => {
        const { browser: b, page } = await launchBrowser(true);
        try {
          await restoreSession(page, config);
          const cachedUrl = config.venueCache?.[venueKey(restaurantName)];
          const restaurant = await findRestaurant(page, restaurantName, city, cachedUrl);

          if (!cachedUrl) {
            saveConfig({ ...config, venueCache: { ...(config.venueCache ?? {}), [venueKey(restaurantName)]: restaurant.url.split('?')[0] } });
          }

          let found = await getAvailableSlots(page, restaurant, date, partySize);
          if (time !== undefined && found.length > 0) {
            const filtered = filterSlotsByTime(found, time);
            if (filtered.length > 0) found = filtered;
          }
          return { restaurant, slots: found };
        } finally {
          await closeBrowser(b);
        }
      });

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            restaurant: (slots as { restaurant: { name: string; url: string } }).restaurant.name,
            date,
            party_size: partySize,
            slots: (slots as { slots: Array<{ time: string; tableType: string; partySize: number; token: string }> }).slots,
          }, null, 2),
        }],
      };
    }

    // ── book_slot ───────────────────────────────────────────────────────────
    if (name === 'book_slot') {
      const restaurantName = String(input['restaurant'] ?? config.defaultRestaurant ?? '');
      const date = String(input['date']);
      const partySize = Number(input['party_size'] ?? config.defaultPartySize ?? 2);
      const slotTime = String(input['slot_time']);
      const city = config.defaultCity ?? 'new-york-ny';

      if (!restaurantName) {
        return { content: [{ type: 'text', text: 'Error: restaurant name required (or set defaultRestaurant in config)' }], isError: true };
      }

      const { browser: b, page } = await launchBrowser(true);
      let reservation;
      try {
        await restoreSession(page, config);
        const cachedUrl = config.venueCache?.[venueKey(restaurantName)];
        const restaurant = await findRestaurant(page, restaurantName, city, cachedUrl);

        if (!cachedUrl) {
          saveConfig({ ...config, venueCache: { ...(config.venueCache ?? {}), [venueKey(restaurantName)]: restaurant.url.split('?')[0] } });
        }

        const slots = await getAvailableSlots(page, restaurant, date, partySize);
        const target = slots.find(s => s.time.toLowerCase() === slotTime.toLowerCase())
          ?? slots.find(s => s.time.toLowerCase().includes(slotTime.toLowerCase()));

        if (!target) {
          return { content: [{ type: 'text', text: `No slot found matching "${slotTime}". Available: ${slots.map(s => s.time).join(', ') || 'none'}` }], isError: true };
        }

        reservation = await bookSlot(page, target);
      } finally {
        await closeBrowser(b);
      }

      return {
        content: [{
          type: 'text',
          text: JSON.stringify(reservation, null, 2),
        }],
      };
    }

    // ── list_reservations ───────────────────────────────────────────────────
    if (name === 'list_reservations') {
      const { browser: b, page } = await launchBrowser(true);
      let reservations;
      try {
        await restoreSession(page, config);
        reservations = await getUpcomingReservations(page);
      } finally {
        await closeBrowser(b);
      }

      return {
        content: [{
          type: 'text',
          text: JSON.stringify(reservations, null, 2),
        }],
      };
    }

    // ── login ───────────────────────────────────────────────────────────────
    if (name === 'login') {
      const email = process.env['RESY_EMAIL'];
      const password = process.env['RESY_PASSWORD'];

      if (!email || !password) {
        return { content: [{ type: 'text', text: 'Error: RESY_EMAIL and RESY_PASSWORD environment variables must be set' }], isError: true };
      }

      const { browser: b, page } = await launchBrowser(true);
      try {
        await login(page, email, password);
        await saveSession(page, config, saveConfig);
      } finally {
        await closeBrowser(b);
      }

      return { content: [{ type: 'text', text: 'Logged in successfully. Session saved.' }] };
    }

    return { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true };

  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { content: [{ type: 'text', text: `Error: ${message}` }], isError: true };
  }
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

const transport = new StdioServerTransport();
await server.connect(transport);
