const fs = require('fs');
const path = require('path');
const { env, validateEnv } = require('./config/env');
const { connectDatabase, disconnectDatabase } = require('./config/db');
const createApp = require('./app');
const logger = require('./utils/logger');
const { startReminderScheduler, stopReminderScheduler } = require('./services/reminderService');

let server;

function ensureStorageDirectories() {
  const dirs = [
    path.join(__dirname, 'uploads', 'profiles'),
    path.join(__dirname, 'private_uploads', 'resumes'),
    path.join(__dirname, 'private_uploads', 'tasks'),
    path.join(__dirname, 'private_uploads', 'submissions'),
    path.join(__dirname, 'private_uploads', 'certificates'),
  ];
  dirs.forEach((dir) => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
}

async function startServer() {
  try {
    validateEnv();
    ensureStorageDirectories();
    await connectDatabase();

    const app = createApp();
    server = app.listen(env.port, () => {
      logger.info(`${env.appName} running on port ${env.port} (${env.nodeEnv})`);
      startReminderScheduler();
    });
  } catch (err) {
    logger.error('Failed to start server', { message: err.message });
    process.exit(1);
  }
}

async function shutdown(signal) {
  logger.info(`Received ${signal}, shutting down gracefully...`);
  stopReminderScheduler();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();
