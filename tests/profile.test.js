const request = require('supertest');
const mongoose = require('mongoose');
const createApp = require('../app');
const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const { removeUploadedFile } = require('../middleware/uploadMiddleware');
const { ROLES } = require('../config/constants');

function extractCsrfToken(html) {
  const match = html.match(/name="_csrf"\s+value="([^"]+)"/);
  return match ? match[1] : '';
}

async function loginAs(app, email, password) {
  const agent = request.agent(app);
  const loginPage = await agent.get('/login');
  await agent
    .post('/login')
    .type('form')
    .send({
      _csrf: extractCsrfToken(loginPage.text),
      email,
      password,
    });
  return agent;
}

describe('User Profile Management & Password Change', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('views profile and updates name, phone, and profile image while ignoring role/status tampering', async () => {
    const user = await User.create({
      name: 'Profile Intern',
      email: 'profile.intern@example.com',
      phone: '+15555000001',
      password: 'Password123',
      role: ROLES.INTERN,
    });

    const agent = await loginAs(app, 'profile.intern@example.com', 'Password123');

    const viewRes = await agent.get('/profile');
    expect(viewRes.status).toBe(200);
    expect(viewRes.text).toContain('Profile Intern');

    const editPage = await agent.get('/profile/edit');
    expect(editPage.status).toBe(200);
    const csrfToken = extractCsrfToken(editPage.text);

    // 1x1 PNG buffer
    const pngBuffer = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );

    const updateRes = await agent
      .post('/profile/edit')
      .field('_csrf', csrfToken)
      .field('name', 'Updated Intern Name')
      .field('phone', '+15559998888')
      .field('role', ROLES.ADMIN) // should be ignored
      .field('isActive', 'false') // should be ignored
      .attach('profileImage', pngBuffer, { filename: 'avatar.png', contentType: 'image/png' });

    expect(updateRes.status).toBe(302);
    expect(updateRes.headers.location).toBe('/profile');

    const updated = await User.findById(user._id);
    expect(updated.name).toBe('Updated Intern Name');
    expect(updated.phone).toBe('+15559998888');
    expect(updated.role).toBe(ROLES.INTERN);
    expect(updated.isActive).toBe(true);
    expect(updated.profileImage).toMatch(/^\/uploads\/profiles\/profile-.*\.png$/);

    // Clean up uploaded test file
    removeUploadedFile(updated.profileImage);
  });

  it('validates profile update inputs and rejects invalid file types', async () => {
    await User.create({
      name: 'Val User',
      email: 'val.user@example.com',
      phone: '+15555000002',
      password: 'Password123',
      role: ROLES.INTERN,
    });

    const agent = await loginAs(app, 'val.user@example.com', 'Password123');
    const editPage = await agent.get('/profile/edit');
    const csrfToken = extractCsrfToken(editPage.text);

    const badTextRes = await agent
      .post('/profile/edit')
      .field('_csrf', csrfToken)
      .field('name', '')
      .field('phone', 'abc');

    expect(badTextRes.status).toBe(422);
    expect(badTextRes.text).toContain('Full name is required');

    const badFileRes = await agent
      .post('/profile/edit')
      .field('_csrf', csrfToken)
      .field('name', 'Valid Name')
      .field('phone', '+15555000002')
      .attach('profileImage', Buffer.from('not an image'), {
        filename: 'script.txt',
        contentType: 'text/plain',
      });

    expect(badFileRes.status).toBe(422);
    expect(badFileRes.text).toContain('Only JPG, PNG, and WEBP');
  });

  it('changes password after verifying current password and revokes other sessions and refresh tokens', async () => {
    const user = await User.create({
      name: 'Pass User',
      email: 'pass.user@example.com',
      phone: '+15555000003',
      password: 'OldPassword123',
      role: ROLES.INTERN,
    });

    // Second browser session + API refresh token
    const otherAgent = await loginAs(app, 'pass.user@example.com', 'OldPassword123');
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'pass.user@example.com', password: 'OldPassword123' });

    const currentAgent = await loginAs(app, 'pass.user@example.com', 'OldPassword123');
    const profilePage = await currentAgent.get('/profile');
    const csrfToken = extractCsrfToken(profilePage.text);

    // Wrong current password rejected
    const wrongCurrent = await currentAgent
      .post('/profile/change-password')
      .type('form')
      .send({
        _csrf: csrfToken,
        currentPassword: 'WrongPassword1',
        newPassword: 'NewPassword456',
        confirmNewPassword: 'NewPassword456',
      });
    expect(wrongCurrent.status).toBe(400);
    expect(wrongCurrent.text).toContain('Current password is incorrect');

    // Valid password change
    const changeRes = await currentAgent
      .post('/profile/change-password')
      .type('form')
      .send({
        _csrf: csrfToken,
        currentPassword: 'OldPassword123',
        newPassword: 'NewPassword456',
        confirmNewPassword: 'NewPassword456',
      });

    expect(changeRes.status).toBe(302);
    expect(changeRes.headers.location).toBe('/profile');

    const freshUser = await User.findById(user._id).select('+password');
    expect(await freshUser.comparePassword('NewPassword456')).toBe(true);
    expect(await RefreshToken.countDocuments({ user: user._id, revokedAt: null })).toBe(0);

    // Other browser session was invalidated
    const otherDash = await otherAgent.get('/intern/dashboard');
    expect(otherDash.status).toBe(302);
    expect(otherDash.headers.location).toBe('/login');

    // Current session remains active with flash message (only 1 authenticated session for this user)
    const afterProfile = await currentAgent.get('/profile');
    expect(afterProfile.status).toBe(200);
    expect(afterProfile.text).toContain('Password changed successfully');
    const userSessionsCount = await mongoose.connection.db
      .collection('sessions')
      .countDocuments({ session: { $regex: String(user._id) } });
    expect(userSessionsCount).toBe(1);
  });
});
