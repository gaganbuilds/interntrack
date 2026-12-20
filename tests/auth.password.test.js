const request = require('supertest');
const mongoose = require('mongoose');
const createApp = require('../app');
const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const passwordService = require('../services/passwordService');
const { ROLES } = require('../config/constants');

function extractCsrfToken(html) {
  const match = html.match(/name="_csrf"\s+value="([^"]+)"/);
  return match ? match[1] : '';
}

describe('Password Management (Forgot & Reset Password)', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('resets password with valid token, hashes new password, and invalidates existing sessions & refresh tokens', async () => {
    const user = await User.create({
      name: 'Reset User',
      email: 'reset@example.com',
      phone: '+15556667788',
      password: 'OldPassword123',
      role: ROLES.INTERN,
    });

    // Create an active browser session
    const agent = request.agent(app);
    const loginPage = await agent.get('/login');
    await agent
      .post('/login')
      .type('form')
      .send({
        _csrf: extractCsrfToken(loginPage.text),
        email: 'reset@example.com',
        password: 'OldPassword123',
      });

    // Create an active API refresh token
    await request(app)
      .post('/api/auth/login')
      .send({
        email: 'reset@example.com',
        password: 'OldPassword123',
      });

    expect(await mongoose.connection.db.collection('sessions').countDocuments()).toBe(1);
    expect(await RefreshToken.countDocuments({ user: user._id, revokedAt: null })).toBe(1);

    // Request password reset
    const resetInfo = await passwordService.requestPasswordReset('reset@example.com');
    expect(resetInfo.rawToken).toBeTruthy();

    // Load reset password form
    const guestAgent = request.agent(app);
    const resetPage = await guestAgent.get(`/reset-password/${resetInfo.rawToken}`);
    expect(resetPage.status).toBe(200);
    const csrfToken = extractCsrfToken(resetPage.text);

    // Submit new password
    const submitRes = await guestAgent
      .post(`/reset-password/${resetInfo.rawToken}`)
      .type('form')
      .send({
        _csrf: csrfToken,
        password: 'NewPassword456',
        confirmPassword: 'NewPassword456',
      });

    expect(submitRes.status).toBe(302);
    expect(submitRes.headers.location).toBe('/login?reset=1');

    // Verify password changed
    const updatedUser = await User.findById(user._id).select('+password');
    expect(await updatedUser.comparePassword('NewPassword456')).toBe(true);
    expect(await updatedUser.comparePassword('OldPassword123')).toBe(false);

    // Verify all existing sessions for this user and refresh tokens were invalidated
    const remainingUserSessions = await mongoose.connection.db
      .collection('sessions')
      .countDocuments({ session: { $regex: String(user._id) } });
    expect(remainingUserSessions).toBe(0);
    expect(await RefreshToken.countDocuments({ user: user._id, revokedAt: null })).toBe(0);

    // Verify previously logged-in browser agent can no longer access protected dashboard
    const dashAfterReset = await agent.get('/dashboard/intern');
    expect(dashAfterReset.status).toBe(302);
    expect(dashAfterReset.headers.location).toBe('/login');

    // Verify token cannot be reused
    const reusePage = await guestAgent.get(`/reset-password/${resetInfo.rawToken}`);
    expect(reusePage.status).toBe(400);
  });

  it('rejects invalid reset tokens cleanly', async () => {
    const res = await request(app).get('/reset-password/nonexistent-invalid-token');
    expect(res.status).toBe(400);
    expect(res.text).toContain('invalid or has expired');
  });
});
