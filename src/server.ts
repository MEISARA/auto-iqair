import app from './app';
import iqairService from './services/iqairService';
import logger from './config/logger';
import { config } from './config';

const PORT = config.port;

// Start the server
const server = app.listen(PORT, async () => {
  logger.info(`Auto IQAir Service is running on port ${PORT}`);

  try {
    // Start the IQAir capture and scheduler service
    await iqairService.start();
  } catch (error) {
    logger.error('Failed to start IQAir service:', error);
    process.exit(1);
  }
});

// Handle graceful shutdown
const gracefulShutdown = async () => {
  logger.info('Shutting down gracefully...');
  await iqairService.stop();
  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
};

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);
