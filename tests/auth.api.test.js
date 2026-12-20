const request = require('supertest');
const createApp = require('../app');
const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const { ROLES } = require('../config/constants');

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  for (const header of setCookieHeaders) {
    if (header.startsWith(`${cookieName}=`)) {
      return header.split(';')[0].slice(cookieName.length + 1);
    }
  }
  return null;
}

describe('REST API JWT Authentication & Refresh Token Rotation', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('registers an INTERN via API, prevents duplicate registration, and blocks role escalation', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'API Intern',
        email: 'api.intern@example.com',
        phone: '+15552223344',
        password: 'Password123',
        role: ROLES.ADMIN,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.role).toBe(ROLES.INTERN);
    expect(res.body.data.user.password).toBeUndefined();

    const dupRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'API Intern 2',
        email: 'api.intern@example.com',
        phone: '+15552223345',
        password: 'Password123',
      });

    expect(dupRes.status).toBe(409);
    expect(dupRes.body.success).toBe(false);
  });

  it('issues JWT access token and HttpOnly refresh token, verifies /api/auth/me, and rotates refresh tokens', async () => {
    await User.create({
      name: 'Token User',
      email: 'token@example.com',
      phone: '+15553334455',
      password: 'Password123',
      role: ROLES.INTERN,
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'token@example.com',
        password: 'Password123',
      });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.accessToken).toBeTruthy();
    const refreshCookie1 = extractCookieValue(loginRes.headers['set-cookie'], 'refreshToken');
    expect(refreshCookie1).toBeTruthy();

    // Access /api/auth/me with Bearer token
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.data.accessToken}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('token@example.com');

    // Unauthorized without token
    const unauthRes = await request(app).get('/api/auth/me');
    expect(unauthRes.status).toBe(401);

    // Rotate refresh token
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [`refreshToken=${refreshCookie1}`]);

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTruthy();
    const refreshCookie2 = extractCookieValue(refreshRes.headers['set-cookie'], 'refreshToken');
    expect(refreshCookie2).toBeTruthy();
    expect(refreshCookie2).not.toBe(refreshCookie1);

    // Reuse detection: replaying refreshCookie1 revokes the entire token family
    const reuseRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [`refreshToken=${refreshCookie1}`]);

    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.code).toBe('TOKEN_REUSE_DETECTED');

    // Now refreshCookie2 must also be revoked
    const afterReuseRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [`refreshToken=${refreshCookie2}`]);
    expect(afterReuseRes.status).toBe(401);
  });

  it('revokes refresh token on /api/auth/logout', async () => {
    await User.create({
      name: 'Logout User',
      email: 'logout.api@example.com',
      phone: '+15554445566',
      password: 'Password123',
      role: ROLES.INTERN,
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'logout.api@example.com',
        password: 'Password123',
      });

    const refreshCookie = extractCookieValue(loginRes.headers['set-cookie'], 'refreshToken');

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', [`refreshToken=${refreshCookie}`]);

    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.success).toBe(true);

    const activeTokens = await RefreshToken.countDocuments({ revokedAt: null });
    expect(activeTokens).toBe(0);

    const refreshAfterLogout = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [`refreshToken=${refreshCookie}`]);
    expect(refreshAfterLogout.status).toBe(401);
  });
});
