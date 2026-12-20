const User = require('../models/User');
const { ROLES } = require('../config/constants');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');
const authService = require('./authService');
const tokenService = require('./tokenService');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function promoteUserToAdmin(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();

  if (!email || !EMAIL_REGEX.test(email)) {
    throw new AppError(
      'ADMIN_EMAIL environment variable must be set to a valid email address.',
      400,
      { code: 'INVALID_ADMIN_EMAIL' }
    );
  }

  const user = await User.findOne({ email });
  if (!user) {
    throw new AppError(
      `No account found for "${email}". Please register the account first at /register before promoting to ADMIN.`,
      404,
      { code: 'USER_NOT_FOUND' }
    );
  }

  if (user.role === ROLES.ADMIN) {
    logger.info('Admin promotion skipped; user is already ADMIN', {
      userId: String(user._id),
      email: user.email,
    });
    return {
      promoted: false,
      alreadyAdmin: true,
      user: user.toObject(),
    };
  }

  const previousRole = user.role;
  user.role = ROLES.ADMIN;
  await user.save();

  // Invalidate existing sessions and refresh tokens so the new ADMIN role takes effect on next login
  await Promise.all([
    authService.invalidateUserSessions(user._id),
    tokenService.revokeAllUserRefreshTokens(user._id),
  ]);

  logger.info('User promoted to ADMIN via CLI', {
    userId: String(user._id),
    email: user.email,
    previousRole,
    newRole: ROLES.ADMIN,
  });

  return {
    promoted: true,
    alreadyAdmin: false,
    previousRole,
    user: user.toObject(),
  };
}

module.exports = {
  promoteUserToAdmin,
};
