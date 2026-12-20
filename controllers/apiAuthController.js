const authService = require('../services/authService');
const tokenService = require('../services/tokenService');
const { env } = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');

const REFRESH_COOKIE_NAME = 'refreshToken';

function getRefreshCookieOptions(expiresAt) {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'strict',
    path: '/api/auth',
    expires: expiresAt,
  };
}

function getRequestMetadata(req) {
  return {
    ip: req.ip,
    userAgent: req.get('user-agent') || null,
  };
}

const register = asyncHandler(async (req, res) => {
  const user = await authService.registerIntern({
    name: req.body.name,
    email: req.body.email,
    phone: req.body.phone,
    password: req.body.password,
  });

  return res.status(201).json({
    success: true,
    message: 'Intern account registered successfully.',
    data: { user },
  });
});

const login = asyncHandler(async (req, res) => {
  const user = await authService.authenticateCredentials({
    email: req.body.email,
    password: req.body.password,
  });

  const { accessToken, refreshToken, refreshExpiresAt, expiresIn } =
    await tokenService.issueTokenPair(user, getRequestMetadata(req));

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions(refreshExpiresAt));

  return res.status(200).json({
    success: true,
    message: 'Authenticated successfully.',
    data: {
      user,
      accessToken,
      expiresIn,
    },
  });
});

const refresh = asyncHandler(async (req, res) => {
  const incomingRefreshToken =
    (req.cookies && req.cookies[REFRESH_COOKIE_NAME]) || req.body.refreshToken;

  const { accessToken, refreshToken, refreshExpiresAt, expiresIn, user } =
    await tokenService.rotateRefreshToken(incomingRefreshToken, getRequestMetadata(req));

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions(refreshExpiresAt));

  return res.status(200).json({
    success: true,
    message: 'Token refreshed successfully.',
    data: {
      user,
      accessToken,
      expiresIn,
    },
  });
});

const logout = asyncHandler(async (req, res) => {
  const incomingRefreshToken =
    (req.cookies && req.cookies[REFRESH_COOKIE_NAME]) || req.body.refreshToken;

  await tokenService.revokeRefreshToken(incomingRefreshToken);

  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'strict',
    path: '/api/auth',
  });

  return res.status(200).json({
    success: true,
    message: 'Logged out successfully.',
  });
});

const me = asyncHandler(async (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      user: req.user,
    },
  });
});

module.exports = {
  register,
  login,
  refresh,
  logout,
  me,
};
