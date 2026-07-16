const fs = require('fs').promises;
const path = require('path');

const COOKIES_PATH = path.join(__dirname, 'cookies.json');

const DELAY_MULTIPLIER = 2.0;

async function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms * DELAY_MULTIPLIER));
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

module.exports = {
    delay,
    saveCookies,
    loadCookies
}; 