const express = require('express');
const apiAuthController = require('../controllers/apiAuthController');
const { verifyJWT, requireActiveAccount } = require('../middleware/authMiddleware');
const { authLimiter } = require('../middleware/rateLimitMiddleware');
const { handleApiValidation } = require('../middleware/validateMiddleware');
const { registerApiValidation, loginValidation } = require('../validators/authValidator');

const router = express.Router();

router.post(
  '/register',
  authLimiter,
  registerApiValidation,
  handleApiValidation,
  apiAuthController.register
);

router.post(
  '/login',
  authLimiter,
  loginValidation,
  handleApiValidation,
  apiAuthController.login
);

router.post('/refresh', authLimiter, apiAuthController.refresh);

router.post('/logout', apiAuthController.logout);

router.get('/me', verifyJWT, requireActiveAccount, apiAuthController.me);

module.exports = router;
