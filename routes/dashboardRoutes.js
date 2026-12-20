const express = require('express');
const dashboardController = require('../controllers/dashboardController');
const {
  requireAuth,
  requireActiveAccount,
  requireRole,
} = require('../middleware/authMiddleware');
const { ROLES } = require('../config/constants');

const router = express.Router();

router.get('/', dashboardController.redirectToDashboard);
router.get('/dashboard', requireAuth, requireActiveAccount, dashboardController.redirectToDashboard);

// Intern Dashboards
router.get(
  ['/intern/dashboard', '/dashboard/intern'],
  requireAuth,
  requireActiveAccount,
  requireRole(ROLES.INTERN, ROLES.ADMIN),
  dashboardController.showInternDashboard
);

// Mentor Dashboards
router.get(
  ['/mentor/dashboard', '/dashboard/mentor'],
  requireAuth,
  requireActiveAccount,
  requireRole(ROLES.MENTOR, ROLES.ADMIN),
  dashboardController.showMentorDashboard
);

// Admin Dashboards & Settings
router.get(
  ['/admin/dashboard', '/dashboard/admin'],
  requireAuth,
  requireActiveAccount,
  requireRole(ROLES.ADMIN),
  dashboardController.showAdminDashboard
);

router.get(
  '/settings',
  requireAuth,
  requireActiveAccount,
  requireRole(ROLES.ADMIN),
  dashboardController.showSettings
);

module.exports = router;
