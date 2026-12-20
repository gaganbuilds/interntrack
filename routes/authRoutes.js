const express = require('express');
const authController = require('../controllers/authController');
const { requireGuest, requireAuth } = require('../middleware/authMiddleware');
const { verifyCsrfToken } = require('../middleware/csrfMiddleware');
const { authLimiter } = require('../middleware/rateLimitMiddleware');
const {
  registerBrowserValidation,
  loginValidation,
  forgotPasswordValidation,
  resetPasswordValidation,
} = require('../validators/authValidator');

const router = express.Router();

router.get('/register', requireGuest, authController.showRegister);
router.post(
  '/register',
  requireGuest,
  authLimiter,
  verifyCsrfToken,
  registerBrowserValidation,
  authController.register
);

router.get('/login', requireGuest, authController.showLogin);
router.post(
  '/login',
  requireGuest,
  authLimiter,
  verifyCsrfToken,
  loginValidation,
  authController.login
);

router.post('/logout', requireAuth, verifyCsrfToken, authController.logout);

router.get('/forgot-password', requireGuest, authController.showForgotPassword);
router.post(
  '/forgot-password',
  requireGuest,
  authLimiter,
  verifyCsrfToken,
  forgotPasswordValidation,
  authController.forgotPassword
);

router.get('/reset-password/:token', requireGuest, authController.showResetPassword);
router.post(
  '/reset-password/:token',
  requireGuest,
  authLimiter,
  verifyCsrfToken,
  resetPasswordValidation,
  authController.resetPassword
);

module.exports = router;
