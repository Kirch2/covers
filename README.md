# righthisway
:mag: Local automation tool for checking restaurant reservations on Resy.com

**Getting Started**

Run the following commands to install dependencies and start the local checker:

```
npm install
npm start
```

### Scripts

- `npm install` - installs dependencies
- `npm start` - runs the local checker
- `npm test` - runs Jest
- `npm run watch` - watches for TypeScript changes

**Built with**

- [TypeScript](https://www.typescriptlang.org/)
- [Jest](https://jestjs.io)
- [Puppeteer](https://jestjs.io)

**Configuration**

Create a `.env` file in the root directory with the following variables:

```
# Resy Credentials
RESY_EMAIL=your_resy_email
RESY_PASSWORD=your_resy_password

# Restaurant Configuration
RESTAURANT_URL=https://resy.com/cities/ny/your-restaurant-slug
TYPE_FILTER=Indoor  # Optional: Indoor, Outdoor, etc.
SEAT_COUNT=2
LOOK_AHEAD_DAY_COUNT=30

# Mode Configuration
RECON_MODE=TRUE  # TRUE for reconnaissance mode, FALSE for live mode
ENABLE_SCREENSHOTS=TRUE
```

**License**

Open source under the MIT License.

Built with :heart: by [kirch2](https://twitter.com/kirch2)
