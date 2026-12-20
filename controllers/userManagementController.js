const { validationResult } = require('express-validator');
const userManagementService = require('../services/userManagementService');
const { ROLE_LIST } = require('../config/constants');
const asyncHandler = require('../utils/asyncHandler');

const listUsers = asyncHandler(async (req, res) => {
  const { search, role, status, page } = req.query;
  const result = await userManagementService.listUsers({
    search,
    role,
    status,
    page,
    limit: 10,
  });

  res.render('admin/users/index', {
    title: 'User Management',
    breadcrumbs: [
      { label: 'Administration', href: '/admin/dashboard' },
      { label: 'Users', href: null },
    ],
    roles: ROLE_LIST,
    ...result,
  });
});

const showUser = asyncHandler(async (req, res) => {
  const validation = validationResult(req);
  if (!validation.isEmpty()) {
    req.flash('error', 'Invalid user identifier.');
    return res.redirect('/admin/users');
  }

  const user = await userManagementService.getUserById(req.params.id);

  return res.render('admin/users/show', {
    title: `User: ${user.name}`,
    breadcrumbs: [
      { label: 'Administration', href: '/admin/dashboard' },
      { label: 'Users', href: '/admin/users' },
      { label: user.name, href: null },
    ],
    targetUser: user,
    roles: ROLE_LIST,
  });
});

const updateStatus = asyncHandler(async (req, res) => {
  const validation = validationResult(req);
  if (!validation.isEmpty()) {
    req.flash('error', validation.array({ onlyFirstError: true })[0].msg);
    return res.redirect('/admin/users');
  }

  const nextIsActive = req.body.isActive === 'true';

  try {
    const updatedUser = await userManagementService.updateUserStatus(
      req.params.id,
      nextIsActive,
      req.user._id
    );
    req.flash(
      'success',
      `${updatedUser.name} has been ${updatedUser.isActive ? 'activated' : 'deactivated'}.`
    );
  } catch (err) {
    req.flash('error', err.message);
  }

  const redirectTo = req.body.redirectTo === 'list' ? '/admin/users' : `/admin/users/${req.params.id}`;
  return res.redirect(redirectTo);
});

const updateRole = asyncHandler(async (req, res) => {
  const validation = validationResult(req);
  if (!validation.isEmpty()) {
    req.flash('error', validation.array({ onlyFirstError: true })[0].msg);
    return res.redirect(`/admin/users/${req.params.id}`);
  }

  try {
    const updatedUser = await userManagementService.updateUserRole(
      req.params.id,
      req.body.role,
      req.user._id
    );
    req.flash('success', `${updatedUser.name}'s role has been updated to ${updatedUser.role}.`);
  } catch (err) {
    req.flash('error', err.message);
  }

  return res.redirect(`/admin/users/${req.params.id}`);
});

module.exports = {
  listUsers,
  showUser,
  updateStatus,
  updateRole,
};
