const jwt = require('jsonwebtoken');
const RefreshToken = require('../models/RefreshToken');
const { env } = require('../config/env');
const { generateRandomToken, hashToken } = require('../utils/crypto');
const AppError = require('../utils/AppError');

function parseDurationToMs(duration) {
  if (typeof duration === 'number') {
    return duration;
  }
  const match = String(duration || '').trim().match(/^(\d+)([smhd])$/i);
  if (!match) {
    return 7 * 24 * 60 * 60 * 1000;
  }
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return value * multipliers[unit];
}

function generateAccessToken(user) {
  const secret = env.jwtAccessSecret || 'test-jwt-access-secret';
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      email: user.email,
      type: 'access',
    },
    secret,
    {
      expiresIn: env.jwtAccessExpiresIn,
      issuer: env.appName,
    }
  );
}

function verifyAccessToken(token) {
  const secret = env.jwtAccessSecret || 'test-jwt-access-secret';
  const payload = jwt.verify(token, secret, {
    issuer: env.appName,
  });

  if (payload.type !== 'access' || !payload.sub) {
    throw new AppError('Invalid access token.', 401, { code: 'INVALID_TOKEN' });
  }

  return payload;
}

async function createRefreshTokenRecord(userId, family, metadata = {}) {
  const rawToken = generateRandomToken(48);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + parseDurationToMs(env.jwtRefreshExpiresIn));

  await RefreshToken.create({
    user: userId,
    tokenHash,
    family,
    expiresAt,
    createdByIp: metadata.ip || null,
    userAgent: metadata.userAgent || null,
  });

  return { rawToken, tokenHash, expiresAt };
}

async function issueTokenPair(user, metadata = {}) {
  const accessToken = generateAccessToken(user);
  const family = generateRandomToken(16);
  const { rawToken: refreshToken, expiresAt } = await createRefreshTokenRecord(
    user._id,
    family,
    metadata
  );

  return {
    accessToken,
    refreshToken,
    refreshExpiresAt: expiresAt,
    expiresIn: env.jwtAccessExpiresIn,
  };
}

async function rotateRefreshToken(rawToken, metadata = {}) {
  if (!rawToken) {
    throw new AppError('Refresh token is required.', 401, { code: 'MISSING_REFRESH_TOKEN' });
  }

  const incomingHash = hashToken(rawToken);
  const existingToken = await RefreshToken.findOne({ tokenHash: incomingHash }).populate('user');

  if (!existingToken) {
    throw new AppError('Invalid refresh token.', 401, { code: 'INVALID_REFRESH_TOKEN' });
  }

  // Detect reuse of a previously rotated or revoked token and revoke the entire token family
  if (existingToken.revokedAt) {
    await RefreshToken.updateMany(
      { user: existingToken.user?._id || existingToken.user, family: existingToken.family, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new AppError('Refresh token reuse detected. Please log in again.', 401, {
      code: 'TOKEN_REUSE_DETECTED',
    });
  }

  if (existingToken.isExpired()) {
    throw new AppError('Refresh token has expired. Please log in again.', 401, {
      code: 'REFRESH_TOKEN_EXPIRED',
    });
  }

  const user = existingToken.user;
  if (!user || !user.isActive) {
    throw new AppError('User account is inactive or unavailable.', 403, {
      code: 'ACCOUNT_INACTIVE',
    });
  }

  const { rawToken: newRefreshToken, tokenHash: newHash, expiresAt } =
    await createRefreshTokenRecord(user._id, existingToken.family, metadata);

  existingToken.revokedAt = new Date();
  existingToken.replacedByTokenHash = newHash;
  await existingToken.save();

  const accessToken = generateAccessToken(user);

  return {
    accessToken,
    refreshToken: newRefreshToken,
    refreshExpiresAt: expiresAt,
    expiresIn: env.jwtAccessExpiresIn,
    user: user.toObject(),
  };
}

async function revokeRefreshToken(rawToken) {
  if (!rawToken) {
    return false;
  }

  const tokenHash = hashToken(rawToken);
  const tokenDoc = await RefreshToken.findOne({ tokenHash });
  if (!tokenDoc || tokenDoc.revokedAt) {
    return false;
  }

  tokenDoc.revokedAt = new Date();
  await tokenDoc.save();
  return true;
}

async function revokeAllUserRefreshTokens(userId) {
  const result = await RefreshToken.updateMany(
    { user: userId, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
  return result.modifiedCount || 0;
}

module.exports = {
  parseDurationToMs,
  generateAccessToken,
  verifyAccessToken,
  issueTokenPair,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserRefreshTokens,
};
