const express = require('express');
const mentorController = require('../controllers/mentorController');
const {
  requireAuth,
  requireActiveAccount,
  requireRole,
} = require('../middleware/authMiddleware');
const { ROLES } = require('../config/constants');

const router = express.Router();
const mentorGuards = [requireAuth, requireActiveAccount, requireRole(ROLES.MENTOR, ROLES.ADMIN)];

router.get('/mentor/interns', ...mentorGuards, mentorController.listAssignedInterns);
router.get('/mentor/interns/:id', ...mentorGuards, mentorController.showAssignedIntern);

module.exports = router;
