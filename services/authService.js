const mongoose = require('mongoose');
const User = require('../models/User');
const { ROLES, ROLE_DASHBOARDS } = require('../config/constants');
const AppError = require('../utils/AppError');

async function registerIntern({ name, email, phone, password }) {
  const normalizedEmail = String(email).trim().toLowerCase();

  const existingUser = await User.findOne({ email: normalizedEmail });
  if (existingUser) {
    throw new AppError('An account with this email address already exists.', 409, {
      code: 'EMAIL_EXISTS',
    });
  }

  // Public registration is strictly restricted to INTERN accounts
  const user = await User.create({
    name: String(name).trim(),
    email: normalizedEmail,
    phone: String(phone).trim(),
    password,
    role: ROLES.INTERN,
  });

  return user.toObject();
}

async function authenticateCredentials({ email, password }) {
  const normalizedEmail = String(email).trim().toLowerCase();

  const user = await User.findOne({ email: normalizedEmail }).select('+password');
  if (!user) {
    throw new AppError('Invalid email or password.', 401, {
      code: 'INVALID_CREDENTIALS',
    });
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw new AppError('Invalid email or password.', 401, {
      code: 'INVALID_CREDENTIALS',
    });
  }

  if (!user.isActive) {
    throw new AppError(
      'Your account has been deactivated. Please contact an administrator.',
      403,
      { code: 'ACCOUNT_INACTIVE' }
    );
  }

  return user.toObject();
}

function getDashboardPathForRole(role) {
  return ROLE_DASHBOARDS[role] || ROLE_DASHBOARDS[ROLES.INTERN];
}

async function invalidateUserSessions(userId, excludeSessionId = null) {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return 0;
  }

  const idString = String(userId);
  const sessionsCollection = mongoose.connection.db.collection('sessions');
  const escapedId = idString.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = {
    session: { $regex: `"userId":"${escapedId}"` },
  };

  if (excludeSessionId) {
    filter._id = { $ne: excludeSessionId };
  }

  const result = await sessionsCollection.deleteMany(filter);
  return result.deletedCount || 0;
}

module.exports = {
  registerIntern,
  authenticateCredentials,
  getDashboardPathForRole,
  invalidateUserSessions,
};
