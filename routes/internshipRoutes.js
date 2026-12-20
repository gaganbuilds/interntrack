const express = require('express');
const internshipController = require('../controllers/internshipController');
const applicationController = require('../controllers/applicationController');
const {
  requireAuth,
  requireActiveAccount,
  requireRole,
} = require('../middleware/authMiddleware');
const { verifyCsrfToken } = require('../middleware/csrfMiddleware');
const { uploadResume } = require('../middleware/resumeUploadMiddleware');
const { applicationLimiter } = require('../middleware/rateLimitMiddleware');
const { ROLES } = require('../config/constants');
const { applyValidation } = require('../validators/applicationValidator');

const router = express.Router();

router.get('/internships', internshipController.browseInternships);
router.get('/internships/:slug', internshipController.showInternshipDetail);

router.post(
  '/internships/:id/apply',
  requireAuth,
  requireActiveAccount,
  requireRole(ROLES.INTERN),
  applicationLimiter,
  uploadResume,
  verifyCsrfToken,
  applyValidation,
  applicationController.submitApplication
);

module.exports = router;
