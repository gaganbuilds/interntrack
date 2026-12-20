const express = require('express');
const adminApplicationController = require('../controllers/adminApplicationController');
const {
  requireAuth,
  requireActiveAccount,
  requireRole,
} = require('../middleware/authMiddleware');
const { verifyCsrfToken } = require('../middleware/csrfMiddleware');
const { ROLES } = require('../config/constants');
const {
  updateApplicationStatusValidation,
  assignMentorValidation,
} = require('../validators/applicationValidator');

const router = express.Router();
const adminGuards = [requireAuth, requireActiveAccount, requireRole(ROLES.ADMIN)];

router.get('/admin/applications', ...adminGuards, adminApplicationController.listApplications);
router.get('/admin/applications/:id', ...adminGuards, adminApplicationController.showApplication);
router.post(
  '/admin/applications/:id/status',
  ...adminGuards,
  verifyCsrfToken,
  updateApplicationStatusValidation,
  adminApplicationController.updateStatus
);
router.post(
  '/admin/applications/:id/assign-mentor',
  ...adminGuards,
  verifyCsrfToken,
  assignMentorValidation,
  adminApplicationController.assignMentor
);

module.exports = router;
