const express = require('express');
const apiApplicationController = require('../controllers/apiApplicationController');
const {
  verifyJWT,
  requireActiveAccount,
  requireRole,
} = require('../middleware/authMiddleware');
const { handleApiValidation } = require('../middleware/validateMiddleware');
const { ROLES } = require('../config/constants');
const {
  updateApplicationStatusValidation,
  assignMentorValidation,
} = require('../validators/applicationValidator');

const router = express.Router();

// Intern & authorized application endpoints
router.get(
  '/applications/my',
  verifyJWT,
  requireActiveAccount,
  requireRole(ROLES.INTERN),
  apiApplicationController.getMyApplications
);

router.get(
  '/applications/:id',
  verifyJWT,
  requireActiveAccount,
  apiApplicationController.getApplicationById
);

// Admin application review endpoints
router.get(
  '/admin/applications',
  verifyJWT,
  requireActiveAccount,
  requireRole(ROLES.ADMIN),
  apiApplicationController.listAdminApplications
);

router.patch(
  '/admin/applications/:id/status',
  verifyJWT,
  requireActiveAccount,
  requireRole(ROLES.ADMIN),
  updateApplicationStatusValidation,
  handleApiValidation,
  apiApplicationController.updateApplicationStatus
);

router.patch(
  '/admin/applications/:id/assign-mentor',
  verifyJWT,
  requireActiveAccount,
  requireRole(ROLES.ADMIN),
  assignMentorValidation,
  handleApiValidation,
  apiApplicationController.assignMentor
);

module.exports = router;
