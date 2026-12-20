const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const corsMiddleware = require('./config/cors');
const { env } = require('./config/env');
const { generalLimiter } = require('./middleware/rateLimitMiddleware');
const sanitizeInput = require('./middleware/sanitizeMiddleware');
const { notFoundHandler, errorHandler } = require('./middleware/errorMiddleware');
const createRouter = require('./routes');

function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));

  // Application-wide EJS locals (always available even if early middleware errors)
  app.locals.appName = env.appName || 'InternTrack';
  app.locals.currentUser = null;
  app.locals.currentPath = '';
  app.locals.csrfToken = '';
  app.locals.flash = {};
  app.locals.notifications = [];
  app.locals.unreadNotificationCount = 0;

  app.use((req, res, next) => {
    res.locals.appName = env.appName || 'InternTrack';
    res.locals.currentPath = req.path;
    res.locals.currentUser = null;
    res.locals.csrfToken = '';
    res.locals.flash = {};
    res.locals.notifications = [];
    res.locals.unreadNotificationCount = 0;
    next();
  });

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", 'https://cdn.jsdelivr.net', 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://cdn.jsdelivr.net', 'https://fonts.gstatic.com'],
          scriptSrc: ["'self'", 'https://cdn.jsdelivr.net'],
          imgSrc: ["'self'", 'data:'],
        },
      },
    })
  );

  app.use(express.static(path.join(__dirname, 'public')));
  app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

  app.use('/api', corsMiddleware);
  app.use(generalLimiter);
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));
  app.use(sanitizeInput);
  app.use(cookieParser());

  app.use(createRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = createApp;
