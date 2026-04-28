import { Browser, BrowserContext, Page, chromium } from 'playwright';
import { config } from '../config';
import { StationData } from '../types';
import logger from '../config/logger';

interface BrowserProfile {
  userAgent: string;
  viewport: { width: number; height: number };
  locale: string;
  timezoneId: string;
  deviceScaleFactor: number;
  platform: string;
  languages: string[];
}

class PlaywrightService {
  private browser: Browser | null = null;
  private readonly browserArgs = [
    '--disable-blink-features=AutomationControlled',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--disable-accelerated-2d-canvas',
    '--no-zygote',
    '--disable-background-networking',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-features=TranslateUI,VizDisplayCompositor',
    '--disable-infobars',
    '--disable-extensions',
    '--disable-popup-blocking',
    '--disable-default-apps',
    '--no-first-run',
    '--no-default-browser-check',
    '--lang=th-TH,th',
  ];
  private readonly browserProfile: BrowserProfile = {
    userAgent:
      process.platform === 'linux'
        ? 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
        : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
    viewport: { width: 1512, height: 982 },
    locale: 'th-TH',
    timezoneId: 'Asia/Bangkok',
    deviceScaleFactor: process.platform === 'linux' ? 1 : 2,
    platform: process.platform === 'linux' ? 'Linux x86_64' : 'MacIntel',
    languages: ['th-TH', 'th', 'en-US', 'en'],
  };
  private readonly sidebarToggleSelectors: readonly string[] = [
    'img[alt="Close panel"]',
    'img[alt="ปิดแผง"]',
    'button[aria-label="Close panel"]',
    'button[aria-label="ปิดแผง"]',
    'button[aria-label*="สลับแถบด้านข้าง"]',
  ];

  async initBrowser(): Promise<Browser> {
    if (this.browser) return this.browser;

    const executablePath =
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;

    this.browser = await chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
      args: this.browserArgs,
    });
    return this.browser;
  }

  async captureMap(): Promise<Buffer> {
    const browser = await this.initBrowser();
    const context = await this.createContext(browser);
    const page = await context.newPage();

    try {
      const { lat, lng, zoomLevel } = config.iqair;
      const iqairUrl = `https://www.iqair.com/th/air-quality-map?zoomLevel=${zoomLevel}&lat=${lat}&lng=${lng}`;

      await page.goto(iqairUrl, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);

      try {
        const selectorList = this.sidebarToggleSelectors.join(', ');
        await page.waitForSelector(selectorList, { timeout: 30000 });
      } catch (error) {
        const htmlSnapshot = await page.content().catch(() => '');

        logger.warn('Sidebar toggle did not appear before collapse attempt', {
          selectors: this.sidebarToggleSelectors,
          url: page.url(),
          errorMessage: error instanceof Error ? error.message : String(error),
          htmlSnapshot,
        });
      }

      await this.tryCollapseSidebar(page);
      await this.forceAnimateSidebarClose(page);

      await page.evaluate(() => {
        document.querySelectorAll('a[href="/th/earth"]').forEach(link => {
          const wrapper = link.closest('div') as HTMLElement | null;
          if (wrapper) {
            wrapper.style.display = 'none';
            wrapper.style.visibility = 'hidden';
            wrapper.style.pointerEvents = 'none';
          }
        });

        const toggleButtons = Array.from(
          document.querySelectorAll('button[aria-label*="สลับแถบด้านข้าง"]')
        ) as HTMLElement[];

        toggleButtons.forEach(button => {
          button.style.display = 'none';
        });

        const selectorsToHide = [
          'header',
          '.announcement',
          '.leaflet-control-zoom',
          '.leaflet-control-attribution',
          'a[href*="/earth"]',
        ];

        selectorsToHide.forEach(selector => {
          document.querySelectorAll(selector).forEach(el => {
            (el as HTMLElement).style.display = 'none';
          });
        });

        // Force-hide large docked panels that remain visible even when the toggle click fails.
        Array.from(document.querySelectorAll('body *'))
          .filter((element): element is HTMLElement => element instanceof HTMLElement)
          .forEach(element => {
            const style = window.getComputedStyle(element);
            if (style.display === 'none' || style.visibility === 'hidden') {
              return;
            }

            const rect = element.getBoundingClientRect();
            const text = (element.innerText || '').replace(/\s+/g, ' ').trim();
            const isOverlayLike =
              style.position === 'fixed' || style.position === 'sticky' || style.position === 'absolute';

            const isLeftDockedPanel =
              rect.left <= 24 &&
              rect.width >= 260 &&
              rect.width <= window.innerWidth * 0.6 &&
              rect.height >= window.innerHeight * 0.45 &&
              isOverlayLike;

            const looksLikeRankingPanel =
              text.includes('AQI') ||
              text.includes('การจัดอันดับ') ||
              text.includes('เมืองหลัก');

            const className = typeof element.className === 'string' ? element.className : '';
            const isAnimatedRankingSidebar =
              className.includes('transition-transform') &&
              className.includes('translate-x') &&
              rect.left <= 24 &&
              rect.width >= 260 &&
              rect.height >= window.innerHeight * 0.45;

            const isRightDockedControlStack =
              rect.right >= window.innerWidth - 8 &&
              rect.width >= 100 &&
              rect.width <= 360 &&
              rect.height >= 36 &&
              isOverlayLike;

            if (isAnimatedRankingSidebar) {
              element.style.display = 'none';
              element.style.visibility = 'hidden';
              element.style.pointerEvents = 'none';
              return;
            }

            if (isLeftDockedPanel || looksLikeRankingPanel || isRightDockedControlStack) {
              element.style.display = 'none';
              element.style.visibility = 'hidden';
              element.style.pointerEvents = 'none';
            }
          });

        // Fallback: if the ranking panel is still docked after the close click/transition,
        // hide it only after giving the animated close state a chance to apply.
        const rankingPanels = Array.from(document.querySelectorAll('div'))
          .filter((element): element is HTMLDivElement => element instanceof HTMLDivElement)
          .filter(element => {
            const text = (element.innerText || '').replace(/\s+/g, ' ').trim();
            const rect = element.getBoundingClientRect();
            const style = window.getComputedStyle(element);

            const looksLikeRankingPanel =
              text.includes('การจัดอันดับเมืองสำคัญทั่วโลก') ||
              text.includes('เมืองหลัก') ||
              text.includes('US AQI') ||
              text.includes('AQI⁺');

            const isLeftPanel =
              rect.left <= 24 &&
              rect.top <= 100 &&
              rect.width >= 300 &&
              rect.height >= 320 &&
              style.display !== 'none' &&
              style.visibility !== 'hidden';

            return looksLikeRankingPanel && isLeftPanel;
          });

        rankingPanels.forEach(panel => {
          const className = typeof panel.className === 'string' ? panel.className : '';
          const rect = panel.getBoundingClientRect();
          const alreadyClosed =
            className.includes('-translate-x-full') ||
            (className.includes('translate-x') && !className.includes('translate-x-0')) ||
            rect.right <= 0;

          if (!alreadyClosed) {
            panel.style.display = 'none';
            panel.style.visibility = 'hidden';
            panel.style.pointerEvents = 'none';
          }
        });
      });

      const mapSelector = '.leaflet-container';
      await page.waitForSelector(mapSelector, { state: 'visible', timeout: 60000 });
      await this.normalizeMapLayout(page, mapSelector);

      await page.waitForTimeout(8000);

      const clip = { x: 0, y: 0, width: 1280, height: 800 };

      if (!clip) {
        throw new Error('Could not determine the visible map clip area');
      }

      const screenshotBuffer = await page.screenshot({
        type: 'png',
        clip,
      });

      return Buffer.from(screenshotBuffer);
    } catch (error) {
      await this.logPageDiagnostics(page, error);
      throw error;
    } finally {
      await context.close();
    }
  }

  private async tryCollapseSidebar(page: Page): Promise<void> {
    // Strategy 1: Try each known selector directly
    for (const selector of this.sidebarToggleSelectors) {
      try {
        const locator = page.locator(selector).first();
        if ((await locator.count()) > 0) {
          await locator.waitFor({ state: 'visible', timeout: 5000 }).catch(() => undefined);
          await locator.click({ timeout: 3000, force: true });
          const collapsed = await this.waitForSidebarCloseTransition(page, selector);
          await page.waitForTimeout(collapsed ? 300 : 1500);
          logger.info(`Sidebar collapsed via selector: ${selector}`);
          return;
        }
      } catch (error) {
        logger.warn(`Sidebar toggle click failed for selector: ${selector}`, {
          errorMessage: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // Strategy 2: Broad DOM search for any close/toggle button in the sidebar area
    try {
      const fallbackClicked = await page.evaluate(() => {
        const candidates = Array.from(
          document.querySelectorAll('button, [role="button"], img[alt], [aria-label]')
        );

        for (const el of candidates) {
          const rect = (el as HTMLElement).getBoundingClientRect();
          const alt = (el.getAttribute('alt') || '').toLowerCase();
          const ariaLabel = (el.getAttribute('aria-label') || '').toLowerCase();
          const label = `${alt} ${ariaLabel}`;

          const isCloseCandidate =
            label.includes('close') ||
            label.includes('ปิด') ||
            label.includes('collapse') ||
            label.includes('toggle') ||
            label.includes('สลับ');

          // Relaxed bounding box — covers different font metrics & layouts
          const isInSidebarArea =
            rect.x >= 0 &&
            rect.x <= 500 &&
            rect.y >= 0 &&
            rect.y <= 600 &&
            rect.width >= 12 &&
            rect.width <= 160 &&
            rect.height >= 12 &&
            rect.height <= 160;

          if (isCloseCandidate && isInSidebarArea) {
            (el as HTMLElement).click();
            return true;
          }
        }

        return false;
      });

      if (fallbackClicked) {
        await page.waitForTimeout(1500);
        logger.info('Sidebar collapsed via fallback DOM search');
        return;
      }
    } catch (error) {
      logger.warn('Fallback sidebar toggle search failed', {
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }

    logger.warn('Toggle button not found or already closed. Proceeding...');
  }

  private async waitForSidebarCloseTransition(page: Page, selector: string): Promise<boolean> {
    try {
      await page.waitForFunction(
        toggleSelector => {
          const button = document.querySelector(toggleSelector) as HTMLElement | null;
          if (!button) {
            return true;
          }

          let current: HTMLElement | null = button;
          let animatedSidebar: HTMLElement | null = null;

          while (current) {
            const className = typeof current.className === 'string' ? current.className : '';
            const rect = current.getBoundingClientRect();

            const isMatchingSidebar =
              className.includes('transition-transform') &&
              className.includes('translate-x') &&
              rect.left <= 24 &&
              rect.width >= 260 &&
              rect.height >= window.innerHeight * 0.45;

            if (isMatchingSidebar) {
              animatedSidebar = current;
              break;
            }

            current = current.parentElement;
          }

          if (!animatedSidebar) {
            return true;
          }

          const className =
            typeof animatedSidebar.className === 'string' ? animatedSidebar.className : '';
          const rect = animatedSidebar.getBoundingClientRect();
          const style = window.getComputedStyle(animatedSidebar);

          const hidden = style.display === 'none' || style.visibility === 'hidden';
          const closedByClass =
            className.includes('-translate-x-full') ||
            (className.includes('translate-x') && !className.includes('translate-x-0'));
          const movedOffscreen = rect.right <= 0 || rect.width === 0;

          return hidden || closedByClass || movedOffscreen;
        },
        selector,
        { timeout: 2000 }
      );

      return true;
    } catch (error) {
      logger.warn('Sidebar close transition did not complete before cleanup', {
        selector,
        errorMessage: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  private async forceAnimateSidebarClose(page: Page): Promise<void> {
    try {
      await page.evaluate(async () => {
        const findSidebar = (): HTMLElement | null => {
          // Strategy 1: Walk up from any known close button
          const closeButton = document.querySelector(
            'img[alt="Close panel"], img[alt="ปิดแผง"], ' +
              'button[aria-label="Close panel"], button[aria-label="ปิดแผง"]'
          ) as HTMLElement | null;

          if (closeButton) {
            let current: HTMLElement | null = closeButton;
            while (current) {
              const className = typeof current.className === 'string' ? current.className : '';
              const rect = current.getBoundingClientRect();

              if (
                (className.includes('transition') || className.includes('translate')) &&
                rect.width >= 240 &&
                rect.height >= window.innerHeight * 0.4
              ) {
                return current;
              }

              current = current.parentElement;
            }
          }

          // Strategy 2: Find sidebar by content + position (works without close button)
          return (
            Array.from(document.querySelectorAll('div'))
              .filter((el): el is HTMLDivElement => el instanceof HTMLDivElement)
              .find(el => {
                const rect = el.getBoundingClientRect();
                const text = (el.innerText || '').replace(/\s+/g, ' ').trim();
                const className = typeof el.className === 'string' ? el.className : '';
                const style = window.getComputedStyle(el);

                const isPositioned =
                  style.position === 'fixed' ||
                  style.position === 'absolute' ||
                  style.position === 'sticky';

                const isLeftSized =
                  rect.left <= 50 &&
                  rect.width >= 240 &&
                  rect.width <= window.innerWidth * 0.7 &&
                  rect.height >= window.innerHeight * 0.4;

                const hasRankingContent =
                  text.includes('การจัดอันดับ') ||
                  text.includes('เมืองหลัก') ||
                  text.includes('AQI') ||
                  text.includes('ranking');

                const hasTransitionClass =
                  className.includes('transition') || className.includes('translate');

                return isLeftSized && (hasRankingContent || hasTransitionClass) && isPositioned;
              }) ?? null
          );
        };

        const sidebar = findSidebar();
        if (!sidebar) {
          return false;
        }

        const rect = sidebar.getBoundingClientRect();
        if (rect.right <= 0 || rect.width === 0) {
          sidebar.style.display = 'none';
          sidebar.style.visibility = 'hidden';
          sidebar.style.pointerEvents = 'none';
          return true;
        }

        // Try animated close, then force-hide
        sidebar.style.willChange = 'transform';
        sidebar.style.transition = 'transform 500ms ease-in-out';
        sidebar.style.transform = `translateX(-${Math.ceil(rect.width + 24)}px)`;
        sidebar.style.pointerEvents = 'none';

        await new Promise(resolve => window.setTimeout(resolve, 550));

        sidebar.style.display = 'none';
        sidebar.style.visibility = 'hidden';
        return true;
      });
    } catch (error) {
      logger.warn('Forced animated sidebar close failed', {
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async normalizeMapLayout(page: Page, selector: string): Promise<void> {
    await page.evaluate(mapSelector => {
      const mapElement = document.querySelector(mapSelector) as HTMLElement | null;
      if (!mapElement) {
        return;
      }

      const hideSelectors = [
        'header',
        '[class*="header"]',
        '[class*="navbar"]',
        '[class*="topbar"]',
        '[class*="announcement"]',
        '[class*="banner"]',
      ];

      hideSelectors.forEach(selectorText => {
        document.querySelectorAll(selectorText).forEach(node => {
          if (!(node instanceof HTMLElement)) return;
          const rect = node.getBoundingClientRect();
          const style = window.getComputedStyle(node);
          const isTopBar = rect.top <= 80 && rect.height <= 220;
          const isOverlayLike =
            style.position === 'fixed' || style.position === 'sticky' || style.position === 'absolute';

          if (isTopBar || isOverlayLike) {
            node.style.display = 'none';
            node.style.visibility = 'hidden';
            node.style.pointerEvents = 'none';
          }
        });
      });

      let current: HTMLElement | null = mapElement;
      let depth = 0;
      while (current && current !== document.body && depth < 8) {
        current.style.top = '0';
        current.style.left = '0';
        current.style.right = '0';
        current.style.bottom = '0';
        current.style.width = '100vw';
        current.style.maxWidth = '100vw';
        current.style.height = '100vh';
        current.style.maxHeight = '100vh';
        current.style.margin = '0';
        current.style.padding = '0';
        current.style.transform = 'none';
        depth += 1;
        current = current.parentElement;
      }

      mapElement.style.position = 'fixed';
      mapElement.style.inset = '0';
      mapElement.style.width = '100vw';
      mapElement.style.height = '100vh';
      mapElement.style.maxWidth = '100vw';
      mapElement.style.maxHeight = '100vh';
      mapElement.style.margin = '0';
      mapElement.style.transform = 'none';

      document.documentElement.style.width = '100vw';
      document.documentElement.style.height = '100vh';
      document.body.style.width = '100vw';
      document.body.style.height = '100vh';
      document.body.style.margin = '0';
      document.body.style.overflow = 'hidden';

      window.scrollTo(0, 0);
      window.dispatchEvent(new Event('resize'));
    }, selector);

    await page.waitForTimeout(1500);
  }

  private async logPageDiagnostics(page: Page, error: unknown): Promise<void> {
    try {
      const diagnostics = await page.evaluate(() => {
        const bodyText = (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 1000);

        const htmlSnippet = (document.documentElement?.outerHTML || '').replace(/\s+/g, ' ').slice(0, 1000);

        const matchedSelectors = Array.from(document.querySelectorAll('*'))
          .map(element => element.className)
          .filter(className => typeof className === 'string' && className.includes('leaflet'))
          .slice(0, 20);

        return {
          title: document.title,
          readyState: document.readyState,
          bodyText,
          htmlSnippet,
          matchedSelectors,
        };
      });

      logger.error('IQAir page diagnostics', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
        errorMessage: error instanceof Error ? error.message : String(error),
        url: page.url(),
        title: diagnostics.title,
        readyState: diagnostics.readyState,
        bodyText: diagnostics.bodyText,
        htmlSnippet: diagnostics.htmlSnippet,
        matchedSelectors: diagnostics.matchedSelectors,
      });
    } catch (diagnosticError) {
      logger.error('Failed to collect page diagnostics', {
        errorName: diagnosticError instanceof Error ? diagnosticError.name : 'UnknownError',
        errorMessage:
          diagnosticError instanceof Error ? diagnosticError.message : String(diagnosticError),
      });
    }
  }

  async composeReportImage(imageBuffer: Buffer, locationName: string, stationData?: StationData): Promise<Buffer> {
    const browser = await this.initBrowser();
    const context = await this.createContext(browser, { deviceScaleFactor: 2 });
    const page = await context.newPage();

    try {
      const timestamp = this.formatThaiTimestamp();
      const details = stationData
        ? [
            `● AQI: ${stationData.aqi} (${stationData.status})`,
            `● สารมลพิษหลัก: ${stationData.mainPollutant}`,
            `● ความเข้มข้น: ${stationData.concentration}`,
            `● อุณหภูมิ: ${stationData.temperature}`,
            `● แรงลม: ${stationData.windSpeed}`,
            `● ความชื้น: ${stationData.humidity}`,
          ]
        : ['● ไม่สามารถดึงข้อมูลสถานีตรวจวัดได้ในรอบนี้'];

      const mapDataUri = `data:image/png;base64,${imageBuffer.toString('base64')}`;
      const html = `
        <!doctype html>
        <html lang="th">
          <head>
            <meta charset="utf-8" />
            <style>
              * { box-sizing: border-box; }
              body {
                margin: 0;
                background: #0b1220;
                font-family: "Noto Sans Thai", "Sarabun", "Thonburi", sans-serif;
              }
              .report {
                position: relative;
                width: 1280px;
                height: 800px;
                overflow: hidden;
                background: #0b1220;
              }
              .map-image {
                position: absolute;
                inset: 0;
                display: block;
                width: 100%;
                height: 100%;
                object-fit: contain;
                object-position: center;
              }
              .overlay {
                position: absolute;
                left: 28px;
                right: 28px;
                bottom: 28px;
                max-width: 620px;
                padding: 22px 24px;
                color: #eff6ff;
                background: linear-gradient(180deg, rgba(15, 23, 42, 0.24) 0%, rgba(15, 23, 42, 0.36) 100%);
                border: 1px solid rgba(255, 255, 255, 0.18);
                border-radius: 24px;
                box-shadow: 0 18px 42px rgba(15, 23, 42, 0.18);
                backdrop-filter: blur(8px);
              }
              .title {
                margin: 0 0 10px;
                font-size: 30px;
                line-height: 1.15;
                font-weight: 700;
              }
              .meta {
                margin: 0 0 14px;
                font-size: 20px;
                line-height: 1.7;
                color: rgba(239, 246, 255, 0.96);
              }
              .meta-row {
                display: flex;
                align-items: flex-start;
                gap: 10px;
              }
              .meta-row + .meta-row {
                margin-top: 4px;
              }
              .icon {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                width: 24px;
                height: 24px;
                flex: 0 0 24px;
                margin-top: 4px;
                color: #99f6e4;
              }
              .icon svg {
                width: 24px;
                height: 24px;
                stroke: currentColor;
              }
              .meta-label {
                flex: 1;
              }
              .section {
                margin: 0 0 12px;
                display: flex;
                align-items: center;
                gap: 10px;
                font-size: 21px;
                font-weight: 700;
                color: #99f6e4;
              }
              .detail-list {
                margin: 0;
                padding: 0;
                list-style: none;
                display: grid;
                gap: 8px;
              }
              .detail-item {
                font-size: 20px;
                line-height: 1.45;
                color: #f8fafc;
              }
              .edge-fade {
                position: absolute;
                inset: 0;
                background: linear-gradient(180deg, rgba(11, 18, 32, 0) 0%, rgba(11, 18, 32, 0.1) 58%, rgba(11, 18, 32, 0.28) 100%);
                pointer-events: none;
              }
            </style>
          </head>
          <body>
            <section class="report">
              <img class="map-image" src="${mapDataUri}" alt="IQAir map" />
              <div class="edge-fade"></div>
              <div class="overlay">
                <h1 class="title">รายงานคุณภาพอากาศล่าสุด</h1>
                <div class="meta">
                  <div class="meta-row">
                    <span class="icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="8"></circle>
                        <path d="M12 8v4l2.5 2.5"></path>
                      </svg>
                    </span>
                    <span class="meta-label">วันที่: ${this.escapeHtml(timestamp)}</span>
                  </div>
                  <div class="meta-row">
                    <span class="icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 21s6-5.2 6-11a6 6 0 1 0-12 0c0 5.8 6 11 6 11Z"></path>
                        <circle cx="12" cy="10" r="2.5"></circle>
                      </svg>
                    </span>
                    <span class="meta-label">พิกัด: ${this.escapeHtml(locationName)}</span>
                  </div>
                </div>
                <div class="section">
                  <span class="icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M14 14.8V5a2 2 0 1 0-4 0v9.8a4 4 0 1 0 4 0Z"></path>
                      <path d="M12 12V6"></path>
                    </svg>
                  </span>
                  <span>ข้อมูลสถานีตรวจวัด:</span>
                </div>
                <ul class="detail-list">
                  ${details
                    .map(row => `<li class="detail-item">${this.escapeHtml(row)}</li>`)
                    .join('')}
                </ul>
              </div>
            </section>
          </body>
        </html>
      `;

      await page.setContent(html, { waitUntil: 'domcontentloaded' });
      const reportElement = page.locator('.report');

      if ((await reportElement.count()) === 0) {
        throw new Error('Could not render the report image container');
      }

      const screenshotBuffer = await reportElement.screenshot({ type: 'png' });
      return Buffer.from(screenshotBuffer);
    } finally {
      await context.close();
    }
  }

  async fetchStationData(url: string): Promise<StationData> {
    const browser = await this.initBrowser();
    const context = await this.createContext(browser);
    const page = await context.newPage();

    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

      const cardSelector = 'div[class*="aqi-box-shadow-"]';
      await page.waitForSelector(cardSelector, { timeout: 30000 });

      const data = await page.evaluate(() => {
        const card = document.querySelector('div[class*="aqi-box-shadow-"]');
        if (!card) return null;

        const getText = (selector: string) => {
          const el = card.querySelector(selector);
          return el ? (el as HTMLElement).innerText.trim() : 'N/A';
        };

        return {
          aqi: getText('.text-lg.font-medium'),
          status: getText('.font-body-l-medium'),
          mainPollutant: getText('.font-body-m-medium .flex p:last-child'),
          concentration: getText('.font-body-m-medium > p'),
          temperature: getText('div.bg-white .flex:nth-child(1) p'),
          windSpeed: getText('div.bg-white .flex:nth-child(2) p'),
          humidity: getText('div.bg-white .flex:nth-child(3) p'),
        };
      });

      if (!data) {
        throw new Error('Failed to extract station data: core element not found');
      }

      return data as StationData;
    } catch (error) {
      logger.error('Error fetching station data:', error);
      throw error;
    } finally {
      await context.close();
    }
  }

  async closeBrowser(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }

  private async createContext(
    browser: Browser,
    options?: { deviceScaleFactor?: number }
  ): Promise<BrowserContext> {
    const profile = this.browserProfile;
    const context = await browser.newContext({
      viewport: profile.viewport,
      screen: profile.viewport,
      deviceScaleFactor: options?.deviceScaleFactor ?? profile.deviceScaleFactor,
      locale: profile.locale,
      timezoneId: profile.timezoneId,
      userAgent: profile.userAgent,
      colorScheme: 'light',
      extraHTTPHeaders: {
        'accept-language': 'th-TH,th;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });

    await context.addInitScript(profile => {
      Object.defineProperty(navigator, 'webdriver', {
        get: () => false,
        configurable: true,
      });

      Object.defineProperty(navigator, 'languages', {
        get: () => profile.languages,
        configurable: true,
      });

      Object.defineProperty(navigator, 'language', {
        get: () => profile.locale,
        configurable: true,
      });

      Object.defineProperty(navigator, 'platform', {
        get: () => profile.platform,
        configurable: true,
      });

      Object.defineProperty(screen, 'width', {
        get: () => profile.viewport.width,
        configurable: true,
      });

      Object.defineProperty(screen, 'height', {
        get: () => profile.viewport.height,
        configurable: true,
      });

      Object.defineProperty(screen, 'availWidth', {
        get: () => profile.viewport.width,
        configurable: true,
      });

      Object.defineProperty(screen, 'availHeight', {
        get: () => profile.viewport.height,
        configurable: true,
      });

      Object.defineProperty(window, 'devicePixelRatio', {
        get: () => profile.deviceScaleFactor,
        configurable: true,
      });
    }, profile);

    return context;
  }

  private formatThaiTimestamp(): string {
    const date = new Date();
    const datePart = new Intl.DateTimeFormat('th-TH', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);

    const timePart = new Intl.DateTimeFormat('th-TH', {
      timeZone: 'Asia/Bangkok',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date);

    return `${datePart} เวลา ${timePart}`;
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}

export default new PlaywrightService();
