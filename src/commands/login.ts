import { Command } from 'commander';
import { input, password } from '@inquirer/prompts';
import ora from 'ora';
import { loadConfig, saveConfig } from '../config/index.js';
import { launchBrowser, closeBrowser, restoreSession, saveSession, isLoggedIn } from '../browser/session.js';
import { login } from '../resy/auth.js';
import { success } from '../utils/display.js';
import { handleError } from '../utils/errors.js';

interface LoginOptions {
  debug: boolean;
}

export const loginCommand = new Command('login')
  .description('Authenticate with Resy and save your session')
  .option('--debug', 'print full stack traces on error', false)
  .action(async (options: LoginOptions) => {
    const { debug } = options;

    // ── 1. Load existing config ───────────────────────────────────────────────
    const config = loadConfig();

    // ── 2. Resolve email ──────────────────────────────────────────────────────
    let email: string;
    const envEmail = process.env['RESY_EMAIL'];
    if (config.email !== undefined && config.email !== '') {
      email = config.email;
    } else if (envEmail !== undefined && envEmail !== '') {
      email = envEmail;
    } else {
      email = await input({ message: 'Email:' });
    }

    // ── 3. Resolve password ───────────────────────────────────────────────────
    let resolvedPassword: string;
    const envPassword = process.env['RESY_PASSWORD'];
    if (envPassword !== undefined && envPassword !== '') {
      resolvedPassword = envPassword;
    } else {
      resolvedPassword = await password({ message: 'Password:' });
    }

    // ── 4. Start spinner ──────────────────────────────────────────────────────
    const spin = ora('Logging in to Resy...').start();

    let browser: import('playwright').Browser | undefined;

    try {
      // ── 5. Launch browser (non-headless) ────────────────────────────────────
      const { browser: b, page } = await launchBrowser(false);
      browser = b;

      // ── 6. Restore existing session cookies ─────────────────────────────────
      await restoreSession(page, config);

      // ── 7. Check if already logged in ───────────────────────────────────────
      const alreadyLoggedIn = await isLoggedIn(page);
      if (alreadyLoggedIn) {
        spin.stop();
        success('Already logged in');
        return;
      }

      // ── 8. Perform login ─────────────────────────────────────────────────────
      await login(page, email, resolvedPassword);

      // ── 9. Persist session cookies ───────────────────────────────────────────
      await saveSession(page, config, saveConfig);

      // ── 10. Report success ───────────────────────────────────────────────────
      spin.stop();
      success('Logged in successfully');
    } catch (e: unknown) {
      // ── 12. Handle errors ─────────────────────────────────────────────────────
      spin.stop();
      handleError(e, debug);
    } finally {
      // ── 13. Always close browser ─────────────────────────────────────────────
      if (browser !== undefined) {
        await closeBrowser(browser);
      }
    }
  });
