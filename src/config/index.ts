import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Config } from '../resy/types.js';

/**
 * Returns the default config directory: ~/.resy-cli
 */
function defaultConfigDir(): string {
  return path.join(os.homedir(), '.resy-cli');
}

/**
 * Returns the path to config.json inside the given directory.
 */
function configFilePath(configDir: string): string {
  return path.join(configDir, 'config.json');
}

/**
 * Reads ~/.resy-cli/config.json (or the file at `configDir`) if it exists,
 * merges in environment variables, and returns a typed Config object.
 *
 * Environment variable precedence (highest wins):
 *   RESY_EMAIL          → email
 *   TIMEZONE            → timezone
 *   DEFAULT_PARTY_SIZE  → defaultPartySize
 *
 * @param configDir  Override the config directory (used by tests).
 */
export function loadConfig(configDir: string = defaultConfigDir()): Config {
  let fileConfig: Config = {};

  const filePath = configFilePath(configDir);
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    fileConfig = JSON.parse(raw) as Config;
  } catch {
    // File missing or unreadable — start with an empty config.
  }

  // Merge environment variables over file values.
  const merged: Config = { ...fileConfig };

  const envEmail = process.env['RESY_EMAIL'];
  if (envEmail !== undefined && envEmail !== '') {
    merged.email = envEmail;
  }

  const envTimezone = process.env['TIMEZONE'];
  if (envTimezone !== undefined && envTimezone !== '') {
    merged.timezone = envTimezone;
  }

  const envPartySize = process.env['DEFAULT_PARTY_SIZE'];
  if (envPartySize !== undefined && envPartySize !== '') {
    const parsed = parseInt(envPartySize, 10);
    if (!isNaN(parsed)) {
      merged.defaultPartySize = parsed;
    }
  }

  return merged;
}

/**
 * Writes `config` to ~/.resy-cli/config.json (or to `configDir`).
 * Creates the directory if it does not exist.
 *
 * Sensitive fields (email, sessionCookies) are written to disk but
 * are never emitted to stdout/stderr by this function.
 *
 * @param config     The Config object to persist.
 * @param configDir  Override the config directory (used by tests).
 */
export function saveConfig(config: Config, configDir: string = defaultConfigDir()): void {
  fs.mkdirSync(configDir, { recursive: true });
  const filePath = configFilePath(configDir);
  fs.writeFileSync(filePath, JSON.stringify(config, null, 2), 'utf-8');
}

/**
 * Deletes ~/.resy-cli/config.json (or the file at `configDir`).
 * Does not throw if the file is already absent.
 *
 * @param configDir  Override the config directory (used by tests).
 */
export function clearConfig(configDir: string = defaultConfigDir()): void {
  const filePath = configFilePath(configDir);
  try {
    fs.unlinkSync(filePath);
  } catch (err) {
    // Ignore "file not found" errors; re-throw anything unexpected.
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw err;
    }
  }
}
