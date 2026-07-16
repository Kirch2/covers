import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearConfig, loadConfig, saveConfig } from '../../src/config/index.js';
import type { Config } from '../../src/resy/types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeTempDir(): string {
  // Create a unique temp directory for each test so tests are fully isolated.
  return fs.mkdtempSync(path.join(os.tmpdir(), 'resy-cli-test-'));
}

function rmTempDir(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const SAMPLE_CONFIG: Config = {
  email: 'test@example.com',
  defaultPartySize: 2,
  defaultTimePreference: '7:30 PM',
  timezone: 'America/New_York',
};

// ---------------------------------------------------------------------------
// loadConfig()
// ---------------------------------------------------------------------------

describe('loadConfig()', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = makeTempDir();
    // Clear any env vars that might bleed between tests.
    delete process.env['RESY_EMAIL'];
    delete process.env['TIMEZONE'];
    delete process.env['DEFAULT_PARTY_SIZE'];
  });

  afterEach(() => {
    rmTempDir(tmpDir);
    delete process.env['RESY_EMAIL'];
    delete process.env['TIMEZONE'];
    delete process.env['DEFAULT_PARTY_SIZE'];
  });

  it('returns an empty object when no config file exists', () => {
    const config = loadConfig(tmpDir);
    expect(config).toEqual({});
  });

  it('reads and parses existing JSON correctly', () => {
    const filePath = path.join(tmpDir, 'config.json');
    fs.writeFileSync(filePath, JSON.stringify(SAMPLE_CONFIG), 'utf-8');

    const config = loadConfig(tmpDir);

    expect(config.email).toBe('test@example.com');
    expect(config.defaultPartySize).toBe(2);
    expect(config.defaultTimePreference).toBe('7:30 PM');
    expect(config.timezone).toBe('America/New_York');
  });

  it('returns an empty object when the config file contains invalid JSON', () => {
    const filePath = path.join(tmpDir, 'config.json');
    fs.writeFileSync(filePath, '{ not valid json }', 'utf-8');

    const config = loadConfig(tmpDir);
    expect(config).toEqual({});
  });

  it('merges RESY_EMAIL env var over file value', () => {
    const filePath = path.join(tmpDir, 'config.json');
    fs.writeFileSync(filePath, JSON.stringify({ email: 'file@example.com' }), 'utf-8');

    process.env['RESY_EMAIL'] = 'env@example.com';
    const config = loadConfig(tmpDir);

    expect(config.email).toBe('env@example.com');
  });

  it('merges TIMEZONE env var over file value', () => {
    const filePath = path.join(tmpDir, 'config.json');
    fs.writeFileSync(filePath, JSON.stringify({ timezone: 'America/Chicago' }), 'utf-8');

    process.env['TIMEZONE'] = 'America/Los_Angeles';
    const config = loadConfig(tmpDir);

    expect(config.timezone).toBe('America/Los_Angeles');
  });

  it('merges DEFAULT_PARTY_SIZE env var over file value', () => {
    const filePath = path.join(tmpDir, 'config.json');
    fs.writeFileSync(filePath, JSON.stringify({ defaultPartySize: 2 }), 'utf-8');

    process.env['DEFAULT_PARTY_SIZE'] = '4';
    const config = loadConfig(tmpDir);

    expect(config.defaultPartySize).toBe(4);
  });

  it('merges all env vars simultaneously, each overriding the matching file field', () => {
    const filePath = path.join(tmpDir, 'config.json');
    fs.writeFileSync(filePath, JSON.stringify(SAMPLE_CONFIG), 'utf-8');

    process.env['RESY_EMAIL'] = 'override@example.com';
    process.env['TIMEZONE'] = 'Europe/London';
    process.env['DEFAULT_PARTY_SIZE'] = '6';

    const config = loadConfig(tmpDir);

    expect(config.email).toBe('override@example.com');
    expect(config.timezone).toBe('Europe/London');
    expect(config.defaultPartySize).toBe(6);
    // Field not overridden by env stays as-is.
    expect(config.defaultTimePreference).toBe('7:30 PM');
  });

  it('ignores DEFAULT_PARTY_SIZE env var when the value is not a valid integer', () => {
    const filePath = path.join(tmpDir, 'config.json');
    fs.writeFileSync(filePath, JSON.stringify({ defaultPartySize: 2 }), 'utf-8');

    process.env['DEFAULT_PARTY_SIZE'] = 'not-a-number';
    const config = loadConfig(tmpDir);

    // Falls back to file value since env value is invalid.
    expect(config.defaultPartySize).toBe(2);
  });

  it('sets email from RESY_EMAIL when no file exists', () => {
    process.env['RESY_EMAIL'] = 'envonly@example.com';
    const config = loadConfig(tmpDir);

    expect(config.email).toBe('envonly@example.com');
  });
});

// ---------------------------------------------------------------------------
// saveConfig()
// ---------------------------------------------------------------------------

describe('saveConfig()', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = makeTempDir();
  });

  afterEach(() => {
    rmTempDir(tmpDir);
  });

  it('creates the config directory if it does not exist', () => {
    const nestedDir = path.join(tmpDir, 'nested', 'config-dir');
    expect(fs.existsSync(nestedDir)).toBe(false);

    saveConfig(SAMPLE_CONFIG, nestedDir);

    expect(fs.existsSync(nestedDir)).toBe(true);
  });

  it('writes valid JSON to config.json inside the config directory', () => {
    saveConfig(SAMPLE_CONFIG, tmpDir);

    const filePath = path.join(tmpDir, 'config.json');
    expect(fs.existsSync(filePath)).toBe(true);

    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Config;
    expect(parsed).toEqual(SAMPLE_CONFIG);
  });

  it('writes pretty-printed JSON (2-space indentation)', () => {
    saveConfig({ defaultPartySize: 2 }, tmpDir);

    const filePath = path.join(tmpDir, 'config.json');
    const raw = fs.readFileSync(filePath, 'utf-8');

    // Pretty-printed JSON contains newlines and indentation.
    expect(raw).toContain('\n');
    expect(raw).toContain('  ');
  });

  it('overwrites an existing config file', () => {
    const filePath = path.join(tmpDir, 'config.json');
    fs.writeFileSync(filePath, JSON.stringify({ email: 'old@example.com' }), 'utf-8');

    saveConfig({ email: 'new@example.com' }, tmpDir);

    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Config;
    expect(parsed.email).toBe('new@example.com');
  });

  it('round-trips a config with sessionCookies correctly', () => {
    const configWithCookies: Config = {
      email: 'user@example.com',
      sessionCookies: [
        {
          name: '__resy_session',
          value: 'abc123',
          domain: 'resy.com',
          path: '/',
          httpOnly: true,
          secure: true,
          sameSite: 'Lax',
        },
      ],
    };

    saveConfig(configWithCookies, tmpDir);

    const filePath = path.join(tmpDir, 'config.json');
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Config;

    expect(parsed.sessionCookies).toHaveLength(1);
    expect(parsed.sessionCookies?.[0]?.name).toBe('__resy_session');
    expect(parsed.sessionCookies?.[0]?.sameSite).toBe('Lax');
  });
});

// ---------------------------------------------------------------------------
// clearConfig()
// ---------------------------------------------------------------------------

describe('clearConfig()', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = makeTempDir();
  });

  afterEach(() => {
    rmTempDir(tmpDir);
  });

  it('removes config.json when it exists', () => {
    const filePath = path.join(tmpDir, 'config.json');
    fs.writeFileSync(filePath, JSON.stringify(SAMPLE_CONFIG), 'utf-8');
    expect(fs.existsSync(filePath)).toBe(true);

    clearConfig(tmpDir);

    expect(fs.existsSync(filePath)).toBe(false);
  });

  it('does not throw when the config file is already absent', () => {
    expect(() => clearConfig(tmpDir)).not.toThrow();
  });

  it('does not throw when called twice in a row', () => {
    const filePath = path.join(tmpDir, 'config.json');
    fs.writeFileSync(filePath, '{}', 'utf-8');

    clearConfig(tmpDir);
    // Second call — file is already gone.
    expect(() => clearConfig(tmpDir)).not.toThrow();
  });

  it('leaves other files in the config directory untouched', () => {
    const configFile = path.join(tmpDir, 'config.json');
    const otherFile = path.join(tmpDir, 'other.txt');
    fs.writeFileSync(configFile, '{}', 'utf-8');
    fs.writeFileSync(otherFile, 'keep me', 'utf-8');

    clearConfig(tmpDir);

    expect(fs.existsSync(configFile)).toBe(false);
    expect(fs.existsSync(otherFile)).toBe(true);
  });
});
