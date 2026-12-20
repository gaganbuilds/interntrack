const express = require('express');
const profileController = require('../controllers/profileController');
const { requireAuth, requireActiveAccount } = require('../middleware/authMiddleware');
const { verifyCsrfToken } = require('../middleware/csrfMiddleware');
const { uploadProfileImage } = require('../middleware/uploadMiddleware');
const {
  updateProfileValidation,
  changePasswordValidation,
} = require('../validators/profileValidator');

const router = express.Router();

router.get('/profile', requireAuth, requireActiveAccount, profileController.showProfile);
router.post(
  '/profile',
  requireAuth,
  requireActiveAccount,
  uploadProfileImage,
  verifyCsrfToken,
  updateProfileValidation,
  profileController.updateProfile
);

router.get('/profile/edit', requireAuth, requireActiveAccount, profileController.showEditProfile);
router.post(
  '/profile/edit',
  requireAuth,
  requireActiveAccount,
  uploadProfileImage,
  verifyCsrfToken,
  updateProfileValidation,
  profileController.updateProfile
);

router.post(
  '/profile/change-password',
  requireAuth,
  requireActiveAccount,
  verifyCsrfToken,
  changePasswordValidation,
  profileController.changePassword
);

module.exports = router;
