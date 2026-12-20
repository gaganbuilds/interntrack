const { validationResult } = require('express-validator');
const authService = require('../services/authService');
const passwordService = require('../services/passwordService');
const { env } = require('../config/env');
const { generateRandomToken } = require('../utils/crypto');
const asyncHandler = require('../utils/asyncHandler');

function extractValidationErrors(req) {
  const result = validationResult(req);
  if (result.isEmpty()) {
    return [];
  }
  return result.array({ onlyFirstError: true }).map((err) => err.msg);
}

const showRegister = (req, res) => {
  res.render('auth/register', {
    title: 'Create Intern Account',
    errors: [],
    formData: { name: '', email: '', phone: '' },
  });
};

const register = asyncHandler(async (req, res) => {
  const errors = extractValidationErrors(req);
  const formData = {
    name: req.body.name || '',
    email: req.body.email || '',
    phone: req.body.phone || '',
  };

  if (errors.length > 0) {
    return res.status(422).render('auth/register', {
      title: 'Create Intern Account',
      errors,
      formData,
    });
  }

  try {
    await authService.registerIntern({
      name: req.body.name,
      email: req.body.email,
      phone: req.body.phone,
      password: req.body.password,
    });
    return res.redirect('/login?registered=1');
  } catch (err) {
    return res.status(err.statusCode || 400).render('auth/register', {
      title: 'Create Intern Account',
      errors: [err.message],
      formData,
    });
  }
});

const showLogin = (req, res) => {
  let successMessage = null;
  if (req.query.registered === '1') {
    successMessage = 'Registration successful. Please sign in with your credentials.';
  } else if (req.query.reset === '1') {
    successMessage = 'Your password has been updated. Please sign in with your new password.';
  } else if (req.query.loggedOut === '1') {
    successMessage = 'You have been signed out safely.';
  }

  res.render('auth/login', {
    title: 'Sign In',
    errors: [],
    successMessage,
    formData: { email: '' },
  });
};

const login = asyncHandler(async (req, res, next) => {
  const errors = extractValidationErrors(req);
  const formData = { email: req.body.email || '' };

  if (errors.length > 0) {
    return res.status(422).render('auth/login', {
      title: 'Sign In',
      errors,
      successMessage: null,
      formData,
    });
  }

  let user;
  try {
    user = await authService.authenticateCredentials({
      email: req.body.email,
      password: req.body.password,
    });
  } catch (err) {
    return res.status(err.statusCode || 401).render('auth/login', {
      title: 'Sign In',
      errors: [err.message],
      successMessage: null,
      formData,
    });
  }

  // Prevent session fixation by regenerating session ID upon login
  return req.session.regenerate((regenErr) => {
    if (regenErr) {
      return next(regenErr);
    }

    req.session.userId = String(user._id);
    req.session.role = user.role;
    req.session.csrfToken = generateRandomToken(32);

    return req.session.save((saveErr) => {
      if (saveErr) {
        return next(saveErr);
      }
      return res.redirect(authService.getDashboardPathForRole(user.role));
    });
  });
});

const logout = (req, res, next) => {
  if (!req.session) {
    return res.redirect('/login?loggedOut=1');
  }

  return req.session.destroy((err) => {
    if (err) {
      return next(err);
    }
    res.clearCookie(env.sessionName, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.isProduction,
    });
    return res.redirect('/login?loggedOut=1');
  });
};

const showForgotPassword = (_req, res) => {
  res.render('auth/forgot-password', {
    title: 'Forgot Password',
    errors: [],
    successMessage: null,
    formData: { email: '' },
  });
};

const forgotPassword = asyncHandler(async (req, res) => {
  const errors = extractValidationErrors(req);
  const formData = { email: req.body.email || '' };

  if (errors.length > 0) {
    return res.status(422).render('auth/forgot-password', {
      title: 'Forgot Password',
      errors,
      successMessage: null,
      formData,
    });
  }

  await passwordService.requestPasswordReset(req.body.email);

  return res.render('auth/forgot-password', {
    title: 'Forgot Password',
    errors: [],
    successMessage:
      'If an active account matches that email address, a password reset link has been generated.',
    formData: { email: '' },
  });
});

const showResetPassword = asyncHandler(async (req, res) => {
  const { token } = req.params;
  try {
    await passwordService.verifyResetToken(token);
    return res.render('auth/reset-password', {
      title: 'Reset Password',
      token,
      tokenValid: true,
      errors: [],
    });
  } catch (err) {
    return res.status(400).render('auth/reset-password', {
      title: 'Reset Password',
      token: '',
      tokenValid: false,
      errors: [err.message],
    });
  }
});

const resetPassword = asyncHandler(async (req, res) => {
  const { token } = req.params;
  const errors = extractValidationErrors(req);

  if (errors.length > 0) {
    return res.status(422).render('auth/reset-password', {
      title: 'Reset Password',
      token,
      tokenValid: true,
      errors,
    });
  }

  try {
    await passwordService.resetPassword(token, req.body.password);
    return res.redirect('/login?reset=1');
  } catch (err) {
    return res.status(err.statusCode || 400).render('auth/reset-password', {
      title: 'Reset Password',
      token,
      tokenValid: false,
      errors: [err.message],
    });
  }
});

module.exports = {
  showRegister,
  register,
  showLogin,
  login,
  logout,
  showForgotPassword,
  forgotPassword,
  showResetPassword,
  resetPassword,
};
