const dotenv = require('dotenv');

dotenv.config();

const parseNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const parseOrigins = (raw) => {
  if (!raw) return ['http://localhost:3000'];
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  port: parseNumber(process.env.PORT, 3000),
  appName: process.env.APP_NAME || 'InternTrack',
  appUrl: process.env.APP_URL || 'http://localhost:3000',

  mongodbUri: process.env.MONGODB_URI || '',

  sessionSecret: process.env.SESSION_SECRET || '',
  sessionName: process.env.SESSION_NAME || 'interntrack.sid',
  sessionMaxAgeMs: parseNumber(process.env.SESSION_MAX_AGE_MS, 24 * 60 * 60 * 1000),

  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || '',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || '',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',

  bcryptSaltRounds: parseNumber(process.env.BCRYPT_SALT_ROUNDS, 12),
  corsOrigins: parseOrigins(process.env.CORS_ORIGIN),
  rateLimitWindowMs: parseNumber(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  rateLimitMax: parseNumber(process.env.RATE_LIMIT_MAX, 100),
  authRateLimitMax: parseNumber(process.env.AUTH_RATE_LIMIT_MAX, 10),

  passwordResetExpiresMinutes: parseNumber(process.env.PASSWORD_RESET_EXPIRES_MINUTES, 15),

  smtp: {
    host: process.env.SMTP_HOST || '',
    port: parseNumber(process.env.SMTP_PORT, 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.EMAIL_FROM || 'no-reply@interntrack.local',
  },
};

function validateEnv() {
  const required = ['mongodbUri', 'sessionSecret', 'jwtAccessSecret', 'jwtRefreshSecret'];
  const missing = required.filter((key) => !env[key]);

  if (missing.length > 0 && !env.isTest) {
    throw new Error(`Missing required environment configuration: ${missing.join(', ')}`);
  }

  if (env.isProduction) {
    const secrets = [env.sessionSecret, env.jwtAccessSecret, env.jwtRefreshSecret];
    const weak = secrets.some(
      (s) => !s || s.length < 32 || s.includes('change_this') || s.includes('dev_interntrack')
    );
    if (weak) {
      throw new Error(
        'Production secrets must be at least 32 characters and must not use default placeholders.'
      );
    }
  }
}

module.exports = { env, validateEnv };
