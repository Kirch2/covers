import { input } from '@inquirer/prompts';
import type { Config } from '../resy/types.js';

/** Flag value when present, else the config default, else an interactive prompt. */
export async function resolveRestaurantName(
  flag: string | undefined,
  config: Config,
): Promise<string> {
  if (flag !== undefined && flag !== '') return flag;
  if (config.defaultRestaurant !== undefined && config.defaultRestaurant !== '') {
    return config.defaultRestaurant;
  }
  return input({ message: 'Restaurant name:' });
}

/** Flag value when present, else prompt for a YYYY-MM-DD date. */
export async function resolveDate(flag: string | undefined): Promise<string> {
  if (flag !== undefined && flag !== '') return flag;
  return input({
    message: 'Date (YYYY-MM-DD):',
    validate: (value: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(value) || 'Please enter a date in YYYY-MM-DD format',
  });
}

/** Flag value when a positive integer, else prompt with the config default. */
export async function resolvePartySize(
  flag: string | undefined,
  config: Config,
): Promise<number> {
  const fallback = config.defaultPartySize ?? 2;
  if (flag !== undefined && flag !== '') {
    const parsed = parseInt(flag, 10);
    return !isNaN(parsed) && parsed > 0 ? parsed : fallback;
  }
  const raw = await input({
    message: 'Party size:',
    default: String(fallback),
    validate: (value: string) => {
      const n = parseInt(value, 10);
      return (Number.isInteger(n) && n > 0) || 'Please enter a positive whole number';
    },
  });
  const parsed = parseInt(raw, 10);
  return !isNaN(parsed) && parsed > 0 ? parsed : fallback;
}

/** Flag value when present, else the config default, else Resy's NYC slug. */
export function resolveCity(flag: string | undefined, config: Config): string {
  if (flag !== undefined && flag !== '') return flag;
  return config.defaultCity ?? 'new-york-ny';
}
