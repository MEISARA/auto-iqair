<p align="center">
  <img src="auto-iqair-banner.png" alt="Auto-IQAir Banner" width="100%" />
</p>

# Auto-IQAir 🌤️🤖

[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=flat&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Playwright](https://img.shields.io/badge/Playwright-2EAD33?style=flat&logo=playwright&logoColor=white)](https://playwright.dev/)
[![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat&logo=docker&logoColor=white)](https://www.docker.com/)

**Auto-IQAir** is an automated monitoring pipeline that captures real-time localized air quality maps from IQAir, superimposes readable environmental data directly onto the image, and reliably dispatches these detailed reports to Telegram.

It acts as your personal environmental alert system—merging geographical visualization with precise meteorological data (AQI, PM2.5, Humidity, Wind Speed, Temperature) into an easily shareable format. 

---

## ✨ Capabilities

Unlike basic API integrations, Auto-IQAir handles complex visual extraction and image processing to ensure your data is intuitive and shareable:

| Feature | Auto-IQAir | Basic Bot |
|---|---|---|
| **Visual Map Capture** | Yes, captures headless browser screenshots | No |
| **Data Overlaying** | Renders AQI & Weather text directly onto images | No |
| **Reverse Geocoding** | Translates coordinates to human-readable names | No |
| **On-Demand Requests** | Type `รายงาน` in Telegram for instant updates | Yes |
| **Multi-Time Cron Scheduler** | Supports multiple precise daily schedules | Basic |
| **Graceful Shutdown** | Cleans up headless browsers & prevents memory leaks | No |

---

## 🚀 Quick Start

### Option 1: Docker (Recommended)
You can deploy Auto-IQAir inside a containerized environment. This avoids local Puppeteer/Chromium dependency conflicts.

```bash
# Clone the repository
git clone https://github.com/MEISARA/auto-iqair.git
cd auto-iqair

# Copy and modify your environment variables
cp .env.example .env

# Start the service
docker-compose up -d
```

### Option 1.1: Docker Compose Dev
Use the development compose file if you want hot-reload behavior with the local source mounted into the container.

```bash
# Clone the repository
git clone https://github.com/MEISARA/auto-iqair.git
cd auto-iqair

# Copy and modify your environment variables
cp .env.example .env

# Start the development container
docker compose -f docker-compose-dev.yml up -d
```

Notes:

- `docker-compose-dev.yml` uses `Dockerfile.dev`
- the project directory is mounted into `/app`
- `npm run dev` is used as the container command
- the container port follows `PORT` from your `.env`
- the default fallback port in `docker-compose-dev.yml` is `3000`, so keeping `PORT=3000` is the simplest option for Docker dev

To stop the development stack:

```bash
docker compose -f docker-compose-dev.yml down
```

To stop it and remove images as well:

```bash
docker compose -f docker-compose-dev.yml down --rmi all
```

To fully clean the development stack, including anonymous volumes and orphan containers:

```bash
docker compose -f docker-compose-dev.yml down --rmi all --volumes --remove-orphans
```

Notes:

- prefer `docker compose` over the older `docker-compose` command
- if image removal fails, another container may still be using that image

### Option 2: Local Development
Ensure you have Node.js 18+ installed.

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
# Ensure .env is populated with your specific variables (Lat, Lng, Telegram ID, etc.)

# 3. Start development server
npm run dev
```

---

## 🌐 How It Works (The Pipeline)

1. **Trigger:** Activated via scheduled Cron Job, an HTTP API call, or an incoming Telegram message (`รายงาน`).
2. **Visual Capture:** Puppeteer launches a headless browser, navigates to the target IQAir map coordinates, removes obtrusive UI panels, and captures a clean snapshot.
3. **Data Extraction:** Scrapes the target station's page for real-time `PM2.5`, `Humidity`, `Wind Speed`, and `Temperature`.
4. **Processing:** Uses reverse-geocoding (Nominatim) to define location names if not explicitly hardcoded. Compiles all data and visually superimposes it onto the map image.
5. **Dispatch:** Dispatches the final composition with an accompanying markdown caption to your configured Telegram Chat ID.

---

## ⚙️ Configuration

Your `.env` file forms the core of the bot's behavior. 

```env
# Target Location Details
IQAIR_LAT=13.577244527342108
IQAIR_LNG=100.62831358460305
IQAIR_ZOOM_LEVEL=13
IQAIR_STATION_URL=https://www.iqair.com/th/thailand/samut-prakan/samut-prakan/prakasawithedsuksa-secondary-school
IQAIR_LOCATION_NAME=Samut Prakan

# Telegram Delivery
TELEGRAM_BOT_TOKEN=YOUR_TELEGRAM_BOT_TOKEN
TELEGRAM_CHAT_ID=YOUR_TARGET_CHAT_ID

# Scheduling (Comma-separated HH:mm, or standard Cron expressions)
CRON_SCHEDULES=06:00,12:00,18:00,23:00
CRON_TIMEZONE=Asia/Bangkok

# Application
PORT=3000
LOG_LEVEL=info
```

---

## 📡 Usage

### Manual Trigger via Telegram
If you need an immediate report outside of the scheduled times, simply message your bot from the authorized Chat ID:
> **`รายงาน`**

*(Note: The bot strictly ignores messages from unauthorized Chat IDs for security).*

### Example Telegram Output
Below is an example of the generated report as delivered in Telegram, including the rendered map card and the message caption with station details.

![Example Telegram report](telegram-report-example.png)

### Manual Trigger via API
Useful for integrating with external automations (like Home Assistant or Apple Shortcuts).
```bash
curl -i -X POST http://localhost:3000/api/trigger-capture
```

### Scheduler Time Zone
Scheduled jobs use `CRON_TIMEZONE` and default to `Asia/Bangkok`. For example:
```env
CRON_SCHEDULES=06:00,08:00,10:30,12:00,15:30,17:00,18:30,20:00
CRON_TIMEZONE=Asia/Bangkok
```
This means `06:00` will run at `06:00` Bangkok time even if the container or host itself is using UTC.

---

## ⚠️ Known Limitations & Caveats
- **DOM Stability:** The script relies on live website structural elements (Classes, IDs). If IQAir updates their UI dramatically, the scraping/screenshot clipping selectors in `src/services/playwrightService.ts` may require adjustments.
- **Stateless:** Currently, there is no database. Reports are generated dynamically and not natively persisted for historical tracking beyond what is logged in Telegram.
- **External Dependency Limit:** Heavily dependent on Nominatim for reverse-geocoding. A fallback name (`IQAIR_LOCATION_NAME`) is used if the external API rate-limits or times out.

---

## 📂 Architecture

```text
src/
├── app.ts                 # Express Setup & Routing
├── server.ts              # Entry Point
├── config/                # Environment Variable validation & Logger
├── services/
│   ├── iqairService.ts    # Main Workflow Orchestration
│   ├── playwrightService.ts# Playwright browser interaction, image processing & scraping
│   ├── telegramService.ts # Telegram API Dispatcher
│   └── locationService.ts # Nominatim Data Resolution
├── types/                 # Shared TypeScript interfaces & types
└── utils/
    └── cronUtils.ts       # Cron expression parsers
```

---

<p align="center">
  <i>Maintained with ❤️ | For educational and personal automation purposes.</i>
</p>
