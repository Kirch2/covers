export interface Restaurant {
  id: string;
  name: string;
  url: string;
  neighborhood?: string;
  cuisine?: string;
}

export interface Slot {
  time: string;       // e.g. "7:30 PM"
  partySize: number;
  tableType: string;  // e.g. "Indoor", "Bar"
  token: string;      // Resy booking token (opaque string)
}

export interface Reservation {
  id: string;
  restaurant: string;
  date: string;       // YYYY-MM-DD
  time: string;       // e.g. "7:30 PM"
  partySize: number;
  confirmationCode?: string;
}

export interface Config {
  email?: string;
  defaultRestaurant?: string;
  defaultPartySize?: number;
  defaultTimePreference?: string; // e.g. "7:30 PM"
  defaultCity?: string;           // Resy city slug, e.g. "new-york-ny"
  venueCache?: Record<string, string>; // restaurant name (lowercase) → venue URL
  timezone?: string;              // IANA timezone string
  sessionCookies?: Array<{
    name: string;
    value: string;
    domain: string;
    path: string;
    expires?: number;
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: 'Strict' | 'Lax' | 'None';
  }>;
}
