export const EMAIL = process.env.EMAIL || "";
export const PASSWORD = process.env.PASSWORD || "";
export const SEAT_COUNT = process.env.SEAT_COUNT || "4";
export const LOOK_AHEAD_DAY_COUNT: number = Number(
  process.env.LOOK_AHEAD_DAY_COUNT
);
export const TYPE_FILTER = process.env.TYPE_FILTER || "";
export const RECON_MODE: boolean = process.env.RECON_MODE === "TRUE";
export const ENABLE_SCREENSHOTS: boolean =
  process.env.ENABLE_SCREENSHOTS === "TRUE";
export const RESTAURANT_URL =
  process.env.RESTAURANT_URL || "https://resy.com/cities/ny/stk-meatpacking";

import { leftPad } from "./leftPad";
export function getDateParam() {
  const lookAheadms = LOOK_AHEAD_DAY_COUNT * 24 * 60 * 60 * 1000;
  const utcOffset = 5 * 60 * 60 * 1000;
  const reservationDate = new Date(
    Number(new Date()) + lookAheadms - utcOffset
  );
  const month = reservationDate.getUTCMonth() + 1;
  const day = reservationDate.getUTCDate();
  const year = reservationDate.getUTCFullYear();
  const dateParam = `${year}-${leftPad(month)}-${leftPad(day)}`;
  return dateParam;
}

export const dateParam = getDateParam();
