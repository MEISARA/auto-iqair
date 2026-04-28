import * as dotenv from 'dotenv';
import { parseTimeToCron } from '../utils/cronUtils';
import { AppConfig } from '../types';

dotenv.config();

export const config: AppConfig = {
  iqair: {
    lat: process.env.IQAIR_LAT || '13.5682078474086',
    lng: process.env.IQAIR_LNG || '100.6144343975272',
    zoomLevel: parseInt(process.env.IQAIR_ZOOM_LEVEL || '13', 10),
    stationUrl: process.env.IQAIR_STATION_URL,
    fallbackLocationName: process.env.IQAIR_LOCATION_NAME || 'สมุทรปราการ',
  },
  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN as string,
    chatId: process.env.TELEGRAM_CHAT_ID as string,
  },
  cronSchedules: (process.env.CRON_SCHEDULES || '0 */6 * * *')
    .split(',')
    .map(time => parseTimeToCron(time.trim())),
  rawSchedules: (process.env.CRON_SCHEDULES || '0 */6 * * *')
    .split(',')
    .map(time => time.trim()),
  cronTimezone: process.env.CRON_TIMEZONE || process.env.TZ || 'Asia/Bangkok',
  port: process.env.PORT || 3000,
  logLevel: process.env.LOG_LEVEL || 'info',
};

// Validate critical config
if (!config.telegram.botToken || !config.telegram.chatId) {
  console.warn('WARNING: TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are required for full functionality.');
}
