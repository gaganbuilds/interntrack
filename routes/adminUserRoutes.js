const express = require('express');
const userManagementController = require('../controllers/userManagementController');
const {
  requireAuth,
  requireActiveAccount,
  requireRole,
} = require('../middleware/authMiddleware');
const { verifyCsrfToken } = require('../middleware/csrfMiddleware');
const { ROLES } = require('../config/constants');
const {
  userIdParamValidation,
  updateUserStatusValidation,
  updateUserRoleValidation,
} = require('../validators/userManagementValidator');

const router = express.Router();

const adminGuards = [requireAuth, requireActiveAccount, requireRole(ROLES.ADMIN)];

router.get('/admin/users', ...adminGuards, userManagementController.listUsers);
router.get('/admin/users/:id', ...adminGuards, userIdParamValidation, userManagementController.showUser);
router.post(
  '/admin/users/:id/status',
  ...adminGuards,
  verifyCsrfToken,
  updateUserStatusValidation,
  userManagementController.updateStatus
);
router.post(
  '/admin/users/:id/role',
  ...adminGuards,
  verifyCsrfToken,
  updateUserRoleValidation,
  userManagementController.updateRole
);

module.exports = router;
