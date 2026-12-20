const express = require('express');
const adminInternshipController = require('../controllers/adminInternshipController');
const {
  requireAuth,
  requireActiveAccount,
  requireRole,
} = require('../middleware/authMiddleware');
const { verifyCsrfToken } = require('../middleware/csrfMiddleware');
const { ROLES } = require('../config/constants');
const { internshipValidation } = require('../validators/internshipValidator');

const router = express.Router();
const adminGuards = [requireAuth, requireActiveAccount, requireRole(ROLES.ADMIN)];

router.get('/admin/internships', ...adminGuards, adminInternshipController.listInternships);
router.get('/admin/internships/create', ...adminGuards, adminInternshipController.showCreateForm);
router.post(
  '/admin/internships',
  ...adminGuards,
  verifyCsrfToken,
  internshipValidation,
  adminInternshipController.createInternship
);
router.get('/admin/internships/:id', ...adminGuards, adminInternshipController.showInternship);
router.get('/admin/internships/:id/edit', ...adminGuards, adminInternshipController.showEditForm);
router.post(
  '/admin/internships/:id/update',
  ...adminGuards,
  verifyCsrfToken,
  internshipValidation,
  adminInternshipController.updateInternship
);
router.post(
  '/admin/internships/:id/delete',
  ...adminGuards,
  verifyCsrfToken,
  adminInternshipController.deleteInternship
);
router.post(
  '/admin/internships/:id/publish',
  ...adminGuards,
  verifyCsrfToken,
  adminInternshipController.publishInternship
);
router.post(
  '/admin/internships/:id/close',
  ...adminGuards,
  verifyCsrfToken,
  adminInternshipController.closeInternship
);
router.post(
  '/admin/internships/:id/complete',
  ...adminGuards,
  verifyCsrfToken,
  adminInternshipController.completeInternship
);

module.exports = router;
