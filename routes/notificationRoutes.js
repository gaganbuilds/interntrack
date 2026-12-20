const express = require('express');
const notificationController = require('../controllers/notificationController');
const { requireAuth, requireActiveAccount } = require('../middleware/authMiddleware');
const { verifyCsrfToken } = require('../middleware/csrfMiddleware');

const router = express.Router();

router.get('/notifications', requireAuth, requireActiveAccount, notificationController.listNotifications);
router.post(
  '/notifications/:id/read',
  requireAuth,
  requireActiveAccount,
  verifyCsrfToken,
  notificationController.markRead
);
router.post(
  '/notifications/read-all',
  requireAuth,
  requireActiveAccount,
  verifyCsrfToken,
  notificationController.markAllRead
);

module.exports = router;
