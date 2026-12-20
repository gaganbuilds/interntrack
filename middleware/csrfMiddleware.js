const { generateRandomToken, safeEqual } = require('../utils/crypto');
const AppError = require('../utils/AppError');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function ensureCsrfToken(req, res, next) {
  if (req.session) {
    if (!req.session.csrfToken) {
      req.session.csrfToken = generateRandomToken(32);
    }
    res.locals.csrfToken = req.session.csrfToken;
  } else {
    res.locals.csrfToken = '';
  }
  return next();
}

function verifyCsrfToken(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const sessionToken = req.session && req.session.csrfToken;
  const submittedToken =
    (req.body && req.body._csrf) || req.headers['x-csrf-token'] || '';

  if (!sessionToken || !submittedToken || !safeEqual(String(sessionToken), String(submittedToken))) {
    return next(
      new AppError('Invalid or missing CSRF security token. Please refresh and try again.', 403, {
        code: 'EBADCSRFTOKEN',
      })
    );
  }

  return next();
}

module.exports = {
  ensureCsrfToken,
  verifyCsrfToken,
};
