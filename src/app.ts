import express from 'express';
import cors from 'cors';
import iqairService from './services/iqairService';
import logger from './config/logger';

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Basic health check
app.get('/api/health', (_req, res) => {
  res.status(200).json({ status: 'ok', service: 'auto-iqair' });
});

// Manual trigger endpoint (to match modular API pattern)
app.post('/api/trigger-capture', async (_req, res) => {
  try {
    logger.info('Manual trigger received via API');
    await iqairService.triggerCapture();
    res.status(200).json({ status: 'success', message: 'Capture triggered' });
  } catch (error) {
    logger.error('Manual trigger failed:', error);
    res.status(500).json({ status: 'error', message: (error as Error).message });
  }
});

export default app;
