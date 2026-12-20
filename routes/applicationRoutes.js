const express = require('express');
const applicationController = require('../controllers/applicationController');
const {
  requireAuth,
  requireActiveAccount,
  requireRole,
} = require('../middleware/authMiddleware');
const { verifyCsrfToken } = require('../middleware/csrfMiddleware');
const { ROLES } = require('../config/constants');

const router = express.Router();
const internGuards = [requireAuth, requireActiveAccount, requireRole(ROLES.INTERN)];

router.get('/intern/internships', ...internGuards, applicationController.listEnrolledInternships);
router.get('/intern/internships/:id', ...internGuards, applicationController.showEnrolledInternship);

router.get('/intern/applications', ...internGuards, applicationController.listMyApplications);
router.get('/intern/applications/:id', ...internGuards, applicationController.showMyApplication);
router.post(
  '/intern/applications/:id/withdraw',
  ...internGuards,
  verifyCsrfToken,
  applicationController.withdrawApplication
);

// Authenticated secure resume download (applicant, ADMIN, or assigned MENTOR)
router.get(
  '/applications/:id/resume',
  requireAuth,
  requireActiveAccount,
  applicationController.downloadResume
);

module.exports = router;
