import { Telegraf } from 'telegraf';
import { config } from '../config';
import { StationData } from '../types';
import logger from '../config/logger';

class TelegramService {
  private bot: Telegraf;
  private isPolling = false;
  private isProcessingReportRequest = false;

  constructor() {
    this.bot = new Telegraf(config.telegram.botToken);
    this.bot.catch((error, ctx) => {
      logger.error('Unhandled Telegram bot error while processing update:', {
        error,
        updateId: ctx.update.update_id,
      });
    });
  }

  async startPolling(onReportRequest: () => Promise<void>): Promise<void> {
    if (!config.telegram.botToken || !config.telegram.chatId) {
      logger.warn('Telegram credentials missing. Skipping Telegram polling startup.');
      return;
    }

    if (this.isPolling) {
      return;
    }

    this.bot.on('text', async (ctx) => {
      const incomingChatId = String(ctx.chat.id);
      const messageText = ctx.message.text.trim();

      if (incomingChatId !== config.telegram.chatId) {
        logger.warn(`Ignoring message from unauthorized chat: ${incomingChatId}`);
        return;
      }

      if (messageText !== 'รายงาน') {
        return;
      }

      logger.info('Received report request from Telegram chat');

      if (this.isProcessingReportRequest) {
        await ctx.reply('กำลังประมวลผลคำขอก่อนหน้าอยู่ครับ รอสักครู่นะครับ...');
        return;
      }

      try {
        this.isProcessingReportRequest = true;
        await ctx.reply('กำลังดึงรายงานล่าสุดให้ครับ...');

        // Do the slow capture/send work in the background so Telegram's
        // per-update handler does not time out and stop polling.
        void onReportRequest()
          .catch(async (error) => {
            logger.error('Failed to process Telegram report request:', error);
            await ctx.reply('ขออภัยครับ เกิดปัญหาระหว่างดึงรายงาน');
          })
          .finally(() => {
            this.isProcessingReportRequest = false;
          });
      } catch (error) {
        this.isProcessingReportRequest = false;
        logger.error('Failed to process Telegram report request:', error);
        await ctx.reply('ขออภัยครับ เกิดปัญหาระหว่างดึงรายงาน');
      }
    });

    try {
      const launchPromise = this.bot.launch({}, () => {
        this.isPolling = true;
        logger.info('Telegram polling started');
      });

      void launchPromise.catch(error => {
        this.isPolling = false;
        // Keep the web app healthy even if Telegram polling stops later.
        logger.warn('Telegram polling stopped unexpectedly. Continuing without Telegram polling.', error);
      });
    } catch (error) {
      // Keep the web app healthy even if Telegram is unavailable or misconfigured.
      logger.warn('Telegram polling failed to start. Continuing without Telegram polling.', error);
    }
  }

  async stopPolling(): Promise<void> {
    if (!this.isPolling) {
      return;
    }

    await this.bot.stop();
    this.isPolling = false;
    logger.info('Telegram polling stopped');
  }

  async sendMapUpdate(imageBuffer: Buffer, locationName: string, stationData?: StationData): Promise<void> {
    if (!config.telegram.botToken || !config.telegram.chatId) {
      logger.warn('Telegram credentials missing. Skipping upload.');
      return;
    }

    try {
      logger.info('Connecting to Telegram and sending photo...');
      
      const timestamp = new Date().toLocaleString('th-TH', { 
        timeZone: 'Asia/Bangkok',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });

      let caption = `📊 *รายงานคุณภาพอากาศล่าสุด*\n🕒 วันที่: ${timestamp}\n📍 พิกัด: ${locationName}`;

      if (stationData) {
        caption += `\n\n🌡️ *ข้อมูลสถานีตรวจวัด:*\n`;
        caption += `● AQI: *${stationData.aqi}* (${stationData.status})\n`;
        caption += `● สารมลพิษหลัก: ${stationData.mainPollutant}\n`;
        caption += `● ความเข้มข้น: ${stationData.concentration}\n`;
        caption += `● อุณหภูมิ: ${stationData.temperature}\n`;
        caption += `● แรงลม: ${stationData.windSpeed}\n`;
        caption += `● ความชื้น: ${stationData.humidity}`;
      }

      await this.bot.telegram.sendPhoto(config.telegram.chatId, { source: imageBuffer }, {
        caption: caption,
        parse_mode: 'Markdown'
      });

      logger.info('Successfully sent screenshot to Telegram!');
    } catch (error) {
      logger.error('Failed to send photo to Telegram:', error);
      throw error;
    }
  }
}

export default new TelegramService();
