import cron, { ScheduledTask } from 'node-cron';
import playwrightService from './playwrightService';
import telegramService from './telegramService';
import locationService from './locationService';
import logger from '../config/logger';
import { config } from '../config';

class IQAirService {
  private cronJobs: ScheduledTask[] = [];
  private captureInFlight: Promise<void> | null = null;

  async start(): Promise<void> {
    logger.info('IQAir Service started');

    // Schedule multiple cron jobs from config
    config.cronSchedules.forEach(schedule => {
      const job = cron.schedule(schedule, async () => {
        logger.info(`Scheduled IQAir capture triggered for schedule: ${schedule} (${config.cronTimezone})`);
        await this.triggerCapture();
      }, {
        timezone: config.cronTimezone,
      });
      this.cronJobs.push(job);
    });

    logger.info(`Scheduled ${this.cronJobs.length} IQAir capture jobs based on config: [${config.rawSchedules.join(', ')}] (timezone: ${config.cronTimezone})`);

    telegramService.startPolling(async () => {
      await this.triggerCapture();
    }).catch(error => {
      logger.warn('Telegram polling startup failed after scheduler initialization.', error);
    });
    
    // Initial run on startup disabled as requested
    // await this.triggerCapture();
  }

  async triggerCapture(): Promise<void> {
    if (this.captureInFlight) {
      logger.warn('Capture request received while another capture is still running. Reusing the in-flight job.');
      return this.captureInFlight;
    }

    this.captureInFlight = this.runCapture();

    try {
      await this.captureInFlight;
    } finally {
      this.captureInFlight = null;
    }
  }

  private async runCapture(): Promise<void> {
    try {
      const imageBuffer = await playwrightService.captureMap();
      const locationName = await locationService.getLocationName();
      
      let stationData;
      if (config.iqair.stationUrl) {
        try {
          stationData = await playwrightService.fetchStationData(config.iqair.stationUrl);
        } catch (error) {
          logger.error('Failed to fetch station data, proceeding with screenshot only:', error);
        }
      }

      const reportImageBuffer = await playwrightService.composeReportImage(imageBuffer, locationName, stationData);
      await telegramService.sendMapUpdate(reportImageBuffer, locationName, stationData);
      logger.info('Capture and send flow completed successfully');
    } catch (error) {
      logger.error('Error in IQAir capture flow:', error);
    }
  }

  async stop(): Promise<void> {
    if (this.cronJobs.length > 0) {
      this.cronJobs.forEach(job => job.stop());
      this.cronJobs = [];
    }
    await telegramService.stopPolling();
    await playwrightService.closeBrowser();
    logger.info('IQAir Service stopped');
  }
}

export default new IQAirService();
