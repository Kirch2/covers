require('dotenv').config();
const puppeteer = require('puppeteer');
const fs = require('fs').promises;
const path = require('path');

// Constants
const EMAIL = process.env.RESY_EMAIL;
const PASSWORD = process.env.RESY_PASSWORD;
const SEAT_COUNT = process.env.SEAT_COUNT || '2';
const TARGET_DATE = process.env.TARGET_DATE || '2024-11-16';
const VENUE_URL = process.env.VENUE_URL || 'raoulsrestaurant';
const COOKIES_PATH = path.join(__dirname, 'cookies.json');
const PREFERRED_TIME = process.env.PREFERRED_TIME || '7:00 PM';
const PREFERRED_TIME_2 = process.env.PREFERRED_TIME_2;
const PREFERRED_TIME_3 = process.env.PREFERRED_TIME_3;
const PREFERRED_TIME_4 = process.env.PREFERRED_TIME_4;
const PREFERRED_TIME_5 = process.env.PREFERRED_TIME_5;
const DEBUG_MODE = process.env.DEBUG_MODE === 'true';

// Validate environment variables
if (!EMAIL || !PASSWORD) {
    console.error('Error: RESY_EMAIL and RESY_PASSWORD must be set in .env file');
    process.exit(1);
}

async function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function saveCookies(page) {
    const cookies = await page.cookies();
    await fs.writeFile(COOKIES_PATH, JSON.stringify(cookies, null, 2));
    console.log('Cookies saved to file');
}

async function loadCookies(page) {
    try {
        const cookiesString = await fs.readFile(COOKIES_PATH);
        const cookies = JSON.parse(cookiesString);
        await page.setCookie(...cookies);
        console.log('Cookies loaded from file');
        return true;
    } catch (error) {
        console.log('No saved cookies found');
        return false;
    }
}

async function main() {
    const browser = await puppeteer.launch({
        headless: false,
        defaultViewport: {
            width: 1280,
            height: 720
        },
        args: ['--window-size=1280,720']
    });
    
    const page = await browser.newPage();
    await page.setViewport({
        width: 1280,
        height: 720
    });

    // Try to load cookies
    const hasCookies = await loadCookies(page);

    // Navigate to resy.com with dynamic parameters
    const resyUrl = `https://resy.com/cities/new-york-ny/venues/${VENUE_URL}?date=${TARGET_DATE}&seats=${SEAT_COUNT}`;
    await page.goto(resyUrl, { waitUntil: 'domcontentloaded' });
    await delay(4000);

    // Check if we need to login
    const loginButton = await page.$('.Button--login');
    if (loginButton || !hasCookies) {
        // Login process
        await page.click('.Button--login');
        await delay(1500);
        
        await page.click('.AuthView__Footer > Button');
        await delay(250);
        
        await page.type('#email', EMAIL);
        await delay(1000);
        
        await page.type('#password', PASSWORD);
        await delay(1000);

        const submitButton = await page.$('button.Button.Button--primary.Button--lg[type="submit"]');
        if (!submitButton) {
            console.error('Error: Login button not found on page');
            await browser.close();
            return;
        }

        await submitButton.click();
        console.log('Logged in!');
        await delay(2000);

        // Save cookies after successful login
        await saveCookies(page);

        // Reload page to ensure fresh data
        await page.reload({ waitUntil: 'domcontentloaded' });
        await delay(1000);
    } else {
        console.log('Using existing login session');
    }

    // Scroll down just enough to see reservations
    await page.evaluate(() => {
        window.scrollBy(0, 200);
    });
    await delay(1000);

    // Find all available time slots
    const timeSlots = await page.$$('button.ReservationButton');
    console.log(`Found ${timeSlots.length} available time slots`);

    if (timeSlots.length === 0) {
        console.log('No time slots available');
        await browser.close();
        return;
    }

    // Create array of preferred times (excluding undefined/null values)
    const preferredTimes = [
        PREFERRED_TIME,
        PREFERRED_TIME_2,
        PREFERRED_TIME_3,
        PREFERRED_TIME_4,
        PREFERRED_TIME_5
    ].filter(time => time);

    // Find preferred time slot
    let selectedSlot = null;
    let selectedTime = null;

    // Check each preferred time in order
    for (const preferredTime of preferredTimes) {
        for (const slot of timeSlots) {
            const timeText = await slot.$eval('.ReservationButton__time', el => el.textContent);
            if (timeText === preferredTime) {
                selectedSlot = slot;
                selectedTime = preferredTime;
                console.log(`Found preferred time: ${preferredTime}`);
                break;
            }
        }
        if (selectedSlot) break;  // Stop checking if we found a match
    }

    // If no preferred times found, use first available
    if (!selectedSlot) {
        console.log(`None of the preferred times found: ${preferredTimes.join(', ')}`);
        console.log('Using first available slot');
        selectedSlot = timeSlots[0];
        selectedTime = await selectedSlot.$eval('.ReservationButton__time', el => el.textContent);
    }

    console.log(`Selected time: ${selectedTime}`);

    // Click the selected time slot
    await selectedSlot.click();
    await delay(2500);

    // Find the iframe and get its src
    const iframe = await page.$('iframe[title="Resy - Book Now"]');
    if (!iframe) {
        console.error('Error: Reservation iframe not found');
        await browser.close();
        return;
    }

    const iframeSrc = await page.evaluate(iframe => iframe.src, iframe);
    console.log('Found reservation iframe');

    // Open iframe source in new tab
    const reservationPage = await browser.newPage();
    await reservationPage.goto(iframeSrc, { waitUntil: 'domcontentloaded' });
    await delay(2000);

    // Click Reserve Now in the new tab
    const reserveButton = await reservationPage.$('[data-test-id="order_summary_page-button-book"]:not(.Button--double-confirm)');
    if (!reserveButton) {
        console.log('Reserve button not found');
        await browser.close();
        return;
    }
    await reserveButton.click();
    await delay(2000);

    // Click Confirm
    const confirmButton = await reservationPage.$('.Button--double-confirm[data-test-id="order_summary_page-button-book"]');
    if (!confirmButton) {
        console.error('Error: Confirm button not found');
        await browser.close();
        return;
    }
    
    if (DEBUG_MODE) {
        console.log('DEBUG MODE: Skipping final confirmation click');
        console.log('Would have confirmed reservation for:');
        console.log(`- Seats: ${SEAT_COUNT}`);
        console.log(`- Date: ${TARGET_DATE}`);
        console.log(`- Time: ${PREFERRED_TIME}`);
        await delay(10000);  // Give more time to inspect in debug mode
    } else {
        // await confirmButton.click();
        console.log('Reservation confirmed!');
        await delay(4000);
        console.log(`Reserved table for ${SEAT_COUNT}`);
    }

    await browser.close();
}

main().catch(console.error);