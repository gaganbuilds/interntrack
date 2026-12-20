const mongoose = require('mongoose');
const User = require('../models/User');
const { ROLES, ROLE_LIST } = require('../config/constants');
const AppError = require('../utils/AppError');
const tokenService = require('./tokenService');
const authService = require('./authService');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function assertValidObjectId(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid user identifier.', 400, { code: 'INVALID_USER_ID' });
  }
}

async function listUsers({ search = '', role = '', status = '', page = 1, limit = 10 } = {}) {
  const query = {};

  const trimmedSearch = String(search || '').trim();
  if (trimmedSearch) {
    const pattern = new RegExp(escapeRegex(trimmedSearch), 'i');
    query.$or = [{ name: pattern }, { email: pattern }];
  }

  if (role && ROLE_LIST.includes(role)) {
    query.role = role;
  }

  if (status === 'active') {
    query.isActive = true;
  } else if (status === 'inactive') {
    query.isActive = false;
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const requestedPage = Math.max(Number(page) || 1, 1);

  const total = await User.countDocuments(query);
  const totalPages = Math.max(Math.ceil(total / safeLimit), 1);
  const currentPage = Math.min(requestedPage, totalPages);
  const skip = (currentPage - 1) * safeLimit;

  const users = await User.find(query)
    .select('name email phone role isActive isEmailVerified profileImage createdAt updatedAt')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(safeLimit)
    .lean();

  return {
    users,
    pagination: {
      total,
      page: currentPage,
      limit: safeLimit,
      totalPages,
      hasPrev: currentPage > 1,
      hasNext: currentPage < totalPages,
    },
    filters: {
      search: trimmedSearch,
      role: query.role || '',
      status: status === 'active' || status === 'inactive' ? status : '',
    },
  };
}

async function getUserById(userId) {
  assertValidObjectId(userId);

  const user = await User.findById(userId)
    .select('name email phone role isActive isEmailVerified profileImage createdAt updatedAt')
    .lean();

  if (!user) {
    throw new AppError('User not found.', 404, { code: 'USER_NOT_FOUND' });
  }

  return user;
}

async function updateUserStatus(targetUserId, nextIsActive, actorUserId) {
  assertValidObjectId(targetUserId);

  const user = await User.findById(targetUserId);
  if (!user) {
    throw new AppError('User not found.', 404, { code: 'USER_NOT_FOUND' });
  }

  const isTargetSelf = String(user._id) === String(actorUserId);
  if (isTargetSelf && !nextIsActive) {
    throw new AppError('You cannot deactivate your own administrator account.', 400, {
      code: 'SELF_DEACTIVATION_FORBIDDEN',
    });
  }

  if (user.role === ROLES.ADMIN && user.isActive && !nextIsActive) {
    const activeAdminCount = await User.countDocuments({
      role: ROLES.ADMIN,
      isActive: true,
    });
    if (activeAdminCount <= 1) {
      throw new AppError('Cannot deactivate the last active administrator.', 400, {
        code: 'LAST_ADMIN_PROTECTED',
      });
    }
  }

  user.isActive = Boolean(nextIsActive);
  await user.save();

  if (!user.isActive) {
    await Promise.all([
      tokenService.revokeAllUserRefreshTokens(user._id),
      authService.invalidateUserSessions(user._id),
    ]);
  }

  return user.toObject();
}

async function updateUserRole(targetUserId, newRole, actorUserId) {
  assertValidObjectId(targetUserId);

  if (!ROLE_LIST.includes(newRole)) {
    throw new AppError('Invalid role specified.', 400, { code: 'INVALID_ROLE' });
  }

  const user = await User.findById(targetUserId);
  if (!user) {
    throw new AppError('User not found.', 404, { code: 'USER_NOT_FOUND' });
  }

  const isTargetSelf = String(user._id) === String(actorUserId);
  if (isTargetSelf && newRole !== ROLES.ADMIN) {
    throw new AppError('You cannot demote your own administrator role.', 400, {
      code: 'SELF_DEMOTION_FORBIDDEN',
    });
  }

  if (user.role === ROLES.ADMIN && user.isActive && newRole !== ROLES.ADMIN) {
    const activeAdminCount = await User.countDocuments({
      role: ROLES.ADMIN,
      isActive: true,
    });
    if (activeAdminCount <= 1) {
      throw new AppError('Cannot demote the last active administrator.', 400, {
        code: 'LAST_ADMIN_PROTECTED',
      });
    }
  }

  if (user.role !== newRole) {
    user.role = newRole;
    await user.save();

    await Promise.all([
      tokenService.revokeAllUserRefreshTokens(user._id),
      authService.invalidateUserSessions(user._id),
    ]);
  }

  return user.toObject();
}

module.exports = {
  listUsers,
  getUserById,
  updateUserStatus,
  updateUserRole,
};
