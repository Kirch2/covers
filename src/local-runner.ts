import puppeteer, { Page } from 'puppeteer';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

interface ReservationConfig {
  email: string;
  password: string;
  restaurantSlug: string;
  restaurantUrl: string;
  seatCount: number;
  typeFilter?: string;
  lookAheadDays: number;
  checkIntervalMinutes?: number;
}

interface AvailableDate {
  date: string | null;
  available: boolean;
}

interface CheckResults {
  timestamp: string;
  restaurant: string;
  seatCount: number;
  availableDates: AvailableDate[];
  url: string;
  error?: string;
}

class ResyChecker {
  private readonly config: ReservationConfig;
  private readonly resultsDir: string;
  private readonly MAX_RETRIES = 3;
  private readonly OPERATION_TIMEOUT = 30000; // 30 seconds

  constructor(config: ReservationConfig) {
    this.config = config;
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    this.resultsDir = path.join(__dirname, '../results');
    
    // Validate required config
    if (!this.config.email || !this.config.password) {
      throw new Error('Email and password are required in configuration');
    }
    
    // Ensure directory exists
    if (!fs.existsSync(this.resultsDir)) {
      fs.mkdirSync(this.resultsDir, { recursive: true });
    }
  }

  private getTimestamp(): string {
    return new Date().toISOString().replace(/[:.]/g, '-');
  }

  private async setupBrowser() {
    return await puppeteer.launch({
      headless: false,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu'
      ],
      defaultViewport: { width: 1280, height: 800 }
    });
  }

  private async saveResults(data: CheckResults): Promise<void> {
    const timestamp = this.getTimestamp();
    const resultsPath = path.join(this.resultsDir, `${this.config.restaurantSlug}-${timestamp}.json`);
    fs.writeFileSync(resultsPath, JSON.stringify(data, null, 2));
    
    // Also update latest results
    const latestPath = path.join(this.resultsDir, `${this.config.restaurantSlug}-latest.json`);
    fs.writeFileSync(latestPath, JSON.stringify(data, null, 2));

    // Clean up old results (keep last 10)
    this.cleanupOldFiles(this.resultsDir, `${this.config.restaurantSlug}-`, '.json', 10);
  }

  private cleanupOldFiles(directory: string, prefix: string, suffix: string, keepCount: number): void {
    const files = fs.readdirSync(directory)
      .filter(file => file.startsWith(prefix) && file.endsWith(suffix))
      .sort()
      .reverse();
    
    if (files.length > keepCount) {
      files.slice(keepCount).forEach(file => {
        fs.unlinkSync(path.join(directory, file));
      });
    }
  }

  private async login(page: Page, retryCount = 0): Promise<void> {
    try {
      console.log(`Attempting login (attempt ${retryCount + 1}/${this.MAX_RETRIES})...`);
      
      // Click login button
      await page.waitForSelector('.Button--login', { timeout: this.OPERATION_TIMEOUT });
      await page.click('.Button--login');
      
      // Wait for and click "Login with email + password" button
      await page.waitForSelector('.AuthView__Footer > Button', { timeout: this.OPERATION_TIMEOUT });
      await page.click('.AuthView__Footer > Button');
      
      // Type email
      await page.waitForSelector('#email', { timeout: this.OPERATION_TIMEOUT });
      await page.type('#email', this.config.email);
      
      // Type password
      await page.waitForSelector('#password', { timeout: this.OPERATION_TIMEOUT });
      await page.type('#password', this.config.password);
      
      // Click login submit button
      await page.waitForSelector('.Button--primary', { timeout: this.OPERATION_TIMEOUT });
      await page.click('.Button--primary');
      
      // Wait for login to complete
      await page.waitForNavigation({ waitUntil: 'networkidle0', timeout: this.OPERATION_TIMEOUT });
      console.log('Login successful');
    } catch (error) {
      if (retryCount < this.MAX_RETRIES - 1) {
        console.log(`Login attempt ${retryCount + 1} failed, retrying...`);
        await this.login(page, retryCount + 1);
      } else {
        throw new Error(`Failed to login after ${this.MAX_RETRIES} attempts: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  async checkReservations(): Promise<void> {
    console.log(`[${new Date().toISOString()}] Starting Resy reservation check...`);
    
    const browser = await this.setupBrowser();
    let page: Page | null = null;

    try {
      page = await browser.newPage();
      
      // First go to main Resy page to log in
      await page.goto('https://resy.com/', { waitUntil: 'networkidle0', timeout: this.OPERATION_TIMEOUT });
      await this.login(page);
      
      // Now navigate to the restaurant page
      console.log(`Checking reservations for: ${this.config.restaurantUrl}`);
      await page.goto(this.config.restaurantUrl, { waitUntil: 'networkidle0', timeout: this.OPERATION_TIMEOUT });
      
      // Wait for calendar to load
      await page.waitForSelector('[data-date]', { timeout: this.OPERATION_TIMEOUT });

      // Check for available dates
      const availableDates = await page.evaluate(() => {
        const dateElements = document.querySelectorAll('[data-date]');
        return Array.from(dateElements).map(el => ({
          date: el.getAttribute('data-date'),
          available: !el.classList.contains('unavailable')
        }));
      });

      const results: CheckResults = {
        timestamp: new Date().toISOString(),
        restaurant: this.config.restaurantSlug,
        seatCount: this.config.seatCount,
        availableDates,
        url: this.config.restaurantUrl
      };

      await this.saveResults(results);
      console.log('Available dates:', availableDates.filter(d => d.available));

    } catch (error) {
      const errorResults: CheckResults = {
        timestamp: new Date().toISOString(),
        restaurant: this.config.restaurantSlug,
        seatCount: this.config.seatCount,
        availableDates: [],
        url: this.config.restaurantUrl,
        error: error instanceof Error ? error.message : String(error)
      };
      await this.saveResults(errorResults);
      console.error('An error occurred:', error);
    } finally {
      if (page) {
        await page.close();
      }
      await browser.close();
    }
  }
}

// Example usage
const config: ReservationConfig = {
  email: process.env.RESY_EMAIL || '',
  password: process.env.RESY_PASSWORD || '',
  restaurantSlug: 'raoulsrestaurant',
  restaurantUrl: process.env.RESTAURANT_URL || 'https://resy.com/cities/ny/raoulsrestaurant',
  seatCount: parseInt(process.env.SEAT_COUNT || '2', 10),
  typeFilter: process.env.TYPE_FILTER,
  lookAheadDays: parseInt(process.env.LOOK_AHEAD_DAY_COUNT || '30', 10),
  checkIntervalMinutes: parseInt(process.env.CHECK_INTERVAL_MINUTES || '5', 10)
};

const checker = new ResyChecker(config);
checker.checkReservations(); 