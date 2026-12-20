const session = require('express-session');
const MongoStore = require('connect-mongo');
const mongoose = require('mongoose');
const { env } = require('./env');

function createSessionMiddleware(options = {}) {
  const mongoUrl = options.mongoUrl || env.mongodbUri;
  const ttlSeconds = Math.floor(env.sessionMaxAgeMs / 1000);

  const storeOptions =
    mongoose.connection.readyState === 1
      ? {
          client: mongoose.connection.getClient(),
          collectionName: 'sessions',
          ttl: ttlSeconds,
          autoRemove: 'native',
          touchAfter: 24 * 3600,
        }
      : {
          mongoUrl,
          collectionName: 'sessions',
          ttl: ttlSeconds,
          autoRemove: 'native',
          touchAfter: 24 * 3600,
        };

  return session({
    name: env.sessionName,
    secret: env.sessionSecret || 'test-session-secret-fallback',
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store: MongoStore.create(storeOptions),
    cookie: {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: 'lax',
      maxAge: env.sessionMaxAgeMs,
    },
  });
}

module.exports = { createSessionMiddleware };
