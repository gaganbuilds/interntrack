const isTest = process.env.NODE_ENV === 'test';

function formatMessage(level, message, meta) {
  const timestamp = new Date().toISOString();
  if (meta && Object.keys(meta).length > 0) {
    return `[${timestamp}] [${level}] ${message} ${JSON.stringify(meta)}`;
  }
  return `[${timestamp}] [${level}] ${message}`;
}

const logger = {
  info(message, meta) {
    if (!isTest) {
      console.log(formatMessage('INFO', message, meta));
    }
  },
  warn(message, meta) {
    if (!isTest) {
      console.warn(formatMessage('WARN', message, meta));
    }
  },
  error(message, meta) {
    if (!isTest) {
      console.error(formatMessage('ERROR', message, meta));
    }
  },
};

module.exports = logger;
