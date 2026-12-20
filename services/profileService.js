const User = require('../models/User');
const AppError = require('../utils/AppError');
const tokenService = require('./tokenService');
const authService = require('./authService');
const { removeUploadedFile } = require('../middleware/uploadMiddleware');

async function getProfileById(userId) {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User profile not found.', 404, { code: 'USER_NOT_FOUND' });
  }
  return user.toObject();
}

async function updateProfile(userId, { name, phone, newProfileImagePath }) {
  const user = await User.findById(userId);
  if (!user) {
    if (newProfileImagePath) {
      removeUploadedFile(newProfileImagePath);
    }
    throw new AppError('User profile not found.', 404, { code: 'USER_NOT_FOUND' });
  }

  const previousImage = user.profileImage;

  user.name = String(name).trim();
  user.phone = String(phone).trim();
  if (newProfileImagePath) {
    user.profileImage = newProfileImagePath;
  }

  await user.save();

  if (newProfileImagePath && previousImage && previousImage !== newProfileImagePath) {
    removeUploadedFile(previousImage);
  }

  return user.toObject();
}

async function changePassword(userId, { currentPassword, newPassword, currentSessionId = null }) {
  const user = await User.findById(userId).select('+password');
  if (!user) {
    throw new AppError('User account not found.', 404, { code: 'USER_NOT_FOUND' });
  }

  const isCurrentValid = await user.comparePassword(currentPassword);
  if (!isCurrentValid) {
    throw new AppError('Current password is incorrect.', 400, {
      code: 'INVALID_CURRENT_PASSWORD',
    });
  }

  user.password = newPassword;
  await user.save();

  await Promise.all([
    tokenService.revokeAllUserRefreshTokens(user._id),
    authService.invalidateUserSessions(user._id, currentSessionId),
  ]);

  return user.toObject();
}

module.exports = {
  getProfileById,
  updateProfile,
  changePassword,
};
