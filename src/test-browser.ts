import puppeteer from 'puppeteer';

async function runBrowserTest() {
    console.log('Starting browser test...');
    
    // Launch browser
    const browser = await puppeteer.launch({
        headless: false, // This makes the browser visible
        defaultViewport: { width: 1280, height: 800 }
    });

    try {
        // Create a new page
        const page = await browser.newPage();
        
        // Navigate to local development server
        console.log('Navigating to localhost:3000...');
        await page.goto('http://localhost:3000', { waitUntil: 'networkidle0' });
        
        // Wait for main content to load
        await page.waitForSelector('nav');
        console.log('Page loaded successfully!');

        // Test navigation menu interaction
        const menuItems = await page.$$('nav a');
        for (const item of menuItems) {
            await item.hover();
            // Wait using evaluate and setTimeout
            await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 500)));
        }

        // Keep the browser open for manual inspection
        console.log('Browser test completed. Press Ctrl+C to close.');
    } catch (error) {
        console.error('An error occurred:', error);
        await browser.close();
    }
}

runBrowserTest().catch(console.error); 