const User = require('../models/User');
const PasswordResetToken = require('../models/PasswordResetToken');
const { env } = require('../config/env');
const { generateRandomToken, hashToken } = require('../utils/crypto');
const AppError = require('../utils/AppError');
const emailService = require('./emailService');
const tokenService = require('./tokenService');
const authService = require('./authService');

async function requestPasswordReset(email) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail });

  // Do not disclose whether the email exists or is active
  if (!user || !user.isActive) {
    return { accepted: true };
  }

  // Invalidate any previous unused reset tokens for this user
  await PasswordResetToken.updateMany(
    { user: user._id, usedAt: null },
    { $set: { usedAt: new Date() } }
  );

  const rawToken = generateRandomToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + env.passwordResetExpiresMinutes * 60 * 1000);

  await PasswordResetToken.create({
    user: user._id,
    tokenHash,
    expiresAt,
  });

  const resetUrl = `${env.appUrl}/reset-password/${rawToken}`;

  await emailService.sendPasswordResetEmail({
    to: user.email,
    name: user.name,
    resetUrl,
  });

  return {
    accepted: true,
    ...(env.isTest ? { rawToken, resetUrl } : {}),
  };
}

async function verifyResetToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') {
    throw new AppError('Password reset link is invalid or has expired.', 400, {
      code: 'INVALID_RESET_TOKEN',
    });
  }

  const tokenHash = hashToken(rawToken);
  const tokenDoc = await PasswordResetToken.findOne({
    tokenHash,
    usedAt: null,
    expiresAt: { $gt: new Date() },
  });

  if (!tokenDoc) {
    throw new AppError('Password reset link is invalid or has expired.', 400, {
      code: 'INVALID_RESET_TOKEN',
    });
  }

  return tokenDoc;
}

async function resetPassword(rawToken, newPassword) {
  const tokenDoc = await verifyResetToken(rawToken);

  const user = await User.findById(tokenDoc.user).select('+password');
  if (!user || !user.isActive) {
    throw new AppError('Account is unavailable or deactivated.', 403, {
      code: 'ACCOUNT_INACTIVE',
    });
  }

  user.password = newPassword;
  await user.save();

  tokenDoc.usedAt = new Date();
  await tokenDoc.save();

  // Invalidate all existing sessions and JWT refresh tokens after password change
  await Promise.all([
    tokenService.revokeAllUserRefreshTokens(user._id),
    authService.invalidateUserSessions(user._id),
  ]);

  return user.toObject();
}

module.exports = {
  requestPasswordReset,
  verifyResetToken,
  resetPassword,
};
