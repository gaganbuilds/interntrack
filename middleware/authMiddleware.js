const User = require('../models/User');
const tokenService = require('../services/tokenService');
const authService = require('../services/authService');
const notificationService = require('../services/notificationService');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const attachSessionUser = asyncHandler(async (req, res, next) => {
  res.locals.currentUser = null;
  res.locals.notifications = [];
  res.locals.unreadNotificationCount = 0;

  if (!req.session || !req.session.userId) {
    return next();
  }

  const user = await User.findById(req.session.userId);
  if (!user || !user.isActive) {
    req.session.destroy(() => {});
    return next();
  }

  req.user = user.toObject();
  res.locals.currentUser = req.user;

  const topbarNotifs = await notificationService.getTopbarNotifications(req.user._id, 5);
  res.locals.notifications = topbarNotifs.items;
  res.locals.unreadNotificationCount = topbarNotifs.unreadCount;

  return next();
});

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.redirect('/login');
  }
  return next();
}

function requireGuest(req, res, next) {
  if (req.user) {
    return res.redirect(authService.getDashboardPathForRole(req.user.role));
  }
  return next();
}

const verifyJWT = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return next(
      new AppError('Authentication token is missing.', 401, {
        code: 'MISSING_ACCESS_TOKEN',
      })
    );
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(
      new AppError('Authentication token is missing.', 401, {
        code: 'MISSING_ACCESS_TOKEN',
      })
    );
  }

  let payload;
  try {
    payload = tokenService.verifyAccessToken(token);
  } catch (_err) {
    return next(
      new AppError('Invalid or expired access token.', 401, {
        code: 'INVALID_ACCESS_TOKEN',
      })
    );
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    return next(new AppError('User no longer exists.', 401, { code: 'USER_NOT_FOUND' }));
  }

  if (!user.isActive) {
    return next(
      new AppError('Your account has been deactivated.', 403, {
        code: 'ACCOUNT_INACTIVE',
      })
    );
  }

  req.user = user.toObject();
  req.jwtPayload = payload;
  return next();
});

function requireActiveAccount(req, res, next) {
  if (!req.user || !req.user.isActive) {
    if (req.originalUrl.startsWith('/api')) {
      return next(
        new AppError('Account is inactive or unauthorized.', 403, {
          code: 'ACCOUNT_INACTIVE',
        })
      );
    }
    return res.status(403).render('errors/403', {
      title: 'Account Inactive',
      message: 'Your account has been deactivated. Please contact an administrator.',
    });
  }
  return next();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      if (req.originalUrl.startsWith('/api')) {
        return next(new AppError('Authentication required.', 401, { code: 'UNAUTHORIZED' }));
      }
      return res.redirect('/login');
    }

    if (!allowedRoles.includes(req.user.role)) {
      if (req.originalUrl.startsWith('/api')) {
        return next(
          new AppError('You do not have permission to access this resource.', 403, {
            code: 'FORBIDDEN',
          })
        );
      }

      return res.status(403).render('errors/403', {
        title: 'Access Denied',
        message: 'You do not have permission to view this page.',
      });
    }

    return next();
  };
}

module.exports = {
  attachSessionUser,
  requireAuth,
  requireGuest,
  verifyJWT,
  requireActiveAccount,
  requireRole,
};
