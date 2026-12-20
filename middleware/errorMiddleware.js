const AppError = require('../utils/AppError');
const { env } = require('../config/env');
const logger = require('../utils/logger');

function notFoundHandler(req, res, next) {
  if (req.originalUrl.startsWith('/api')) {
    return next(
      new AppError(`Route ${req.method} ${req.originalUrl} not found.`, 404, {
        code: 'NOT_FOUND',
      })
    );
  }

  return res.status(404).render('errors/404', {
    title: 'Page Not Found',
    path: req.originalUrl,
  });
}

function normalizeError(err) {
  if (err instanceof AppError) {
    return err;
  }

  if (err && err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return new AppError(`An account with this ${field} already exists.`, 409, {
      code: 'DUPLICATE_KEY',
    });
  }

  if (err && err.name === 'ValidationError') {
    const details = Object.values(err.errors || {}).map((item) => ({
      field: item.path,
      message: item.message,
    }));
    return new AppError('Validation failed.', 422, {
      code: 'VALIDATION_ERROR',
      details,
    });
  }

  if (err && err.name === 'CastError') {
    return new AppError('Invalid identifier format.', 400, { code: 'INVALID_ID' });
  }

  if (err && err.message === 'Not allowed by CORS policy') {
    return new AppError('Origin not allowed by CORS policy.', 403, { code: 'CORS_FORBIDDEN' });
  }

  return new AppError('An unexpected internal error occurred.', 500, {
    code: 'INTERNAL_ERROR',
  });
}

function errorHandler(err, req, res, _next) {
  const normalized = normalizeError(err);

  if (normalized.statusCode >= 500) {
    logger.error('Unhandled server error', {
      message: err.message,
      stack: env.isProduction ? undefined : err.stack,
      path: req.originalUrl,
    });
  }

  if (req.originalUrl.startsWith('/api')) {
    const payload = {
      success: false,
      message: normalized.message,
      ...(normalized.code ? { code: normalized.code } : {}),
      ...(normalized.details ? { errors: normalized.details } : {}),
    };

    if (!env.isProduction && normalized.statusCode >= 500 && err.stack) {
      payload.stack = err.stack;
    }

    return res.status(normalized.statusCode).json(payload);
  }

  if (normalized.statusCode === 403) {
    return res.status(403).render('errors/403', {
      title: 'Access Denied',
      message: normalized.message,
      appName: res.locals.appName || env.appName || 'InternTrack',
      currentUser: res.locals.currentUser || null,
    });
  }

  if (normalized.statusCode === 404) {
    return res.status(404).render('errors/404', {
      title: 'Page Not Found',
      path: req.originalUrl,
      appName: res.locals.appName || env.appName || 'InternTrack',
      currentUser: res.locals.currentUser || null,
    });
  }

  return res.status(normalized.statusCode).render('errors/500', {
    title: 'Server Error',
    message:
      env.isProduction && normalized.statusCode >= 500
        ? 'Something went wrong on our end. Please try again later.'
        : normalized.message,
    appName: res.locals.appName || env.appName || 'InternTrack',
    currentUser: res.locals.currentUser || null,
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
