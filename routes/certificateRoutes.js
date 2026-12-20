const express = require('express');
const certificateController = require('../controllers/certificateController');
const {
  requireAuth,
  requireActiveAccount,
  requireRole,
} = require('../middleware/authMiddleware');
const { verifyCsrfToken } = require('../middleware/csrfMiddleware');
const { ROLES } = require('../config/constants');

const router = express.Router();
const adminGuards = [requireAuth, requireActiveAccount, requireRole(ROLES.ADMIN)];
const internGuards = [requireAuth, requireActiveAccount, requireRole(ROLES.INTERN)];

// Public verification (no authentication required)
router.get('/certificates/verify', certificateController.showPublicVerification);
router.get('/certificates/verify/:certificateId', certificateController.showPublicVerification);

// Intern certificates
router.get('/intern/certificates', ...internGuards, certificateController.listInternCertificates);

// Authenticated PDF download (Intern owner or ADMIN)
router.get(
  '/certificates/:id/download',
  requireAuth,
  requireActiveAccount,
  certificateController.downloadCertificate
);

// Admin certificate management
router.get('/admin/certificates', ...adminGuards, certificateController.listAdminCertificates);
router.post(
  '/admin/certificates/issue/:enrollmentId',
  ...adminGuards,
  verifyCsrfToken,
  certificateController.issueCertificate
);
router.post(
  '/admin/certificates/:id/revoke',
  ...adminGuards,
  verifyCsrfToken,
  certificateController.revokeCertificate
);

module.exports = router;
