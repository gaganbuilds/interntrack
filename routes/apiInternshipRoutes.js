const express = require('express');
const apiInternshipController = require('../controllers/apiInternshipController');
const apiApplicationController = require('../controllers/apiApplicationController');
const {
  verifyJWT,
  requireActiveAccount,
  requireRole,
} = require('../middleware/authMiddleware');
const { handleApiValidation } = require('../middleware/validateMiddleware');
const { uploadResume } = require('../middleware/resumeUploadMiddleware');
const { applicationLimiter } = require('../middleware/rateLimitMiddleware');
const { ROLES } = require('../config/constants');
const { internshipValidation } = require('../validators/internshipValidator');
const { applyValidation } = require('../validators/applicationValidator');

const router = express.Router();

function optionalJWT(req, res, next) {
  if (!req.headers.authorization) {
    return next();
  }
  return verifyJWT(req, res, next);
}

router.get('/', optionalJWT, apiInternshipController.listInternships);
router.get('/:id', optionalJWT, apiInternshipController.getInternship);

router.post(
  '/',
  verifyJWT,
  requireActiveAccount,
  requireRole(ROLES.ADMIN),
  internshipValidation,
  handleApiValidation,
  apiInternshipController.createInternship
);

router.patch(
  '/:id',
  verifyJWT,
  requireActiveAccount,
  requireRole(ROLES.ADMIN),
  internshipValidation,
  handleApiValidation,
  apiInternshipController.updateInternship
);

router.delete(
  '/:id',
  verifyJWT,
  requireActiveAccount,
  requireRole(ROLES.ADMIN),
  apiInternshipController.deleteInternship
);

router.post(
  '/:id/apply',
  verifyJWT,
  requireActiveAccount,
  requireRole(ROLES.INTERN),
  applicationLimiter,
  uploadResume,
  applyValidation,
  handleApiValidation,
  apiApplicationController.applyToInternship
);

module.exports = router;
