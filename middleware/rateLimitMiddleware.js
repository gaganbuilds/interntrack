const rateLimit = require('express-rate-limit');
const { env } = require('../config/env');

const generalLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: env.rateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.isTest,
  message: {
    success: false,
    message: 'Too many requests from this IP. Please try again later.',
  },
});

const authLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: env.authRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.isTest,
  handler(req, res) {
    if (req.originalUrl.startsWith('/api')) {
      return res.status(429).json({
        success: false,
        message: 'Too many authentication attempts. Please try again later.',
      });
    }
    return res.status(429).render('errors/403', {
      title: 'Too Many Attempts',
      message: 'Too many authentication attempts from your IP. Please wait a few minutes and try again.',
    });
  },
});

const applicationLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.isTest,
  handler(req, res) {
    if (req.originalUrl.startsWith('/api')) {
      return res.status(429).json({
        success: false,
        message: 'Too many application submissions. Please try again later.',
      });
    }
    return res.status(429).render('errors/403', {
      title: 'Too Many Submissions',
      message: 'Too many application submissions from your IP. Please wait before trying again.',
    });
  },
});

const submissionLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.isTest,
  message: {
    success: false,
    message: 'Too many submission requests. Please try again later.',
  },
});

const evaluationLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.isTest,
  message: {
    success: false,
    message: 'Too many review or evaluation requests. Please try again later.',
  },
});

module.exports = {
  generalLimiter,
  authLimiter,
  applicationLimiter,
  submissionLimiter,
  evaluationLimiter,
};
