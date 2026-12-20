const request = require('supertest');
const mongoose = require('mongoose');
const createApp = require('../app');
const User = require('../models/User');
const { ROLES } = require('../config/constants');

function extractCsrfToken(html) {
  const match = html.match(/name="_csrf"\s+value="([^"]+)"/);
  return match ? match[1] : '';
}

describe('Browser Session Authentication & Registration', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('registers an INTERN via browser form, hashes password, and ignores client-supplied role', async () => {
    const agent = request.agent(app);
    const getRes = await agent.get('/register');
    expect(getRes.status).toBe(200);
    const csrfToken = extractCsrfToken(getRes.text);
    expect(csrfToken).toBeTruthy();

    const postRes = await agent
      .post('/register')
      .type('form')
      .send({
        _csrf: csrfToken,
        name: 'Jane Intern',
        email: 'jane@example.com',
        phone: '+1 555 010 1234',
        password: 'Password123',
        confirmPassword: 'Password123',
        role: ROLES.ADMIN, // attempt privilege escalation
      });

    expect(postRes.status).toBe(302);
    expect(postRes.headers.location).toBe('/login?registered=1');

    const user = await User.findOne({ email: 'jane@example.com' }).select('+password');
    expect(user).toBeTruthy();
    expect(user.role).toBe(ROLES.INTERN);
    expect(user.password).not.toBe('Password123');
    expect(await user.comparePassword('Password123')).toBe(true);
  });

  it('prevents duplicate email registration and validates mismatched passwords', async () => {
    await User.create({
      name: 'Existing User',
      email: 'dup@example.com',
      phone: '+15550001111',
      password: 'Password123',
      role: ROLES.INTERN,
    });

    const agent = request.agent(app);
    const getRes = await agent.get('/register');
    const csrfToken = extractCsrfToken(getRes.text);

    const dupRes = await agent
      .post('/register')
      .type('form')
      .send({
        _csrf: csrfToken,
        name: 'Another User',
        email: 'dup@example.com',
        phone: '+15550002222',
        password: 'Password123',
        confirmPassword: 'Password123',
      });

    expect(dupRes.status).toBe(409);
    expect(dupRes.text).toContain('already exists');

    const mismatchRes = await agent
      .post('/register')
      .type('form')
      .send({
        _csrf: csrfToken,
        name: 'Mismatch User',
        email: 'new@example.com',
        phone: '+15550003333',
        password: 'Password123',
        confirmPassword: 'Password999',
      });

    expect(mismatchRes.status).toBe(422);
    expect(mismatchRes.text).toContain('Passwords do not match');
  });

  it('rejects browser POST requests without a valid CSRF token', async () => {
    const res = await request(app)
      .post('/login')
      .type('form')
      .send({
        email: 'anyone@example.com',
        password: 'Password123',
      });

    expect(res.status).toBe(403);
    expect(res.text).toContain('CSRF');
  });

  it('logs in with valid credentials, persists session in MongoDB, and invalidates session on logout', async () => {
    await User.create({
      name: 'Active Intern',
      email: 'intern@example.com',
      phone: '+15550112233',
      password: 'Password123',
      role: ROLES.INTERN,
    });

    const agent = request.agent(app);
    const loginPage = await agent.get('/login');
    const csrfToken = extractCsrfToken(loginPage.text);

    const loginRes = await agent
      .post('/login')
      .type('form')
      .send({
        _csrf: csrfToken,
        email: 'intern@example.com',
        password: 'Password123',
      });

    expect(loginRes.status).toBe(302);
    expect(loginRes.headers.location).toBe('/dashboard/intern');

    // Session persisted in MongoDB sessions collection
    const sessionCount = await mongoose.connection.db.collection('sessions').countDocuments();
    expect(sessionCount).toBe(1);

    // Authenticated request succeeds
    const dashRes = await agent.get('/dashboard/intern');
    expect(dashRes.status).toBe(200);
    expect(dashRes.text).toContain('Active Intern');

    // Extract fresh CSRF token from dashboard for logout
    const logoutCsrf = extractCsrfToken(dashRes.text);
    const logoutRes = await agent
      .post('/logout')
      .type('form')
      .send({ _csrf: logoutCsrf });

    expect(logoutRes.status).toBe(302);
    expect(logoutRes.headers.location).toBe('/login?loggedOut=1');

    // Session removed and protected route redirects to login
    const afterCount = await mongoose.connection.db.collection('sessions').countDocuments();
    expect(afterCount).toBe(0);

    const protectedAfterLogout = await agent.get('/dashboard/intern');
    expect(protectedAfterLogout.status).toBe(302);
    expect(protectedAfterLogout.headers.location).toBe('/login');
  });

  it('rejects invalid credentials and inactive accounts on login', async () => {
    await User.create({
      name: 'Inactive Intern',
      email: 'inactive@example.com',
      phone: '+15550119999',
      password: 'Password123',
      role: ROLES.INTERN,
      isActive: false,
    });

    const agent = request.agent(app);
    const loginPage = await agent.get('/login');
    const csrfToken = extractCsrfToken(loginPage.text);

    const badPass = await agent
      .post('/login')
      .type('form')
      .send({
        _csrf: csrfToken,
        email: 'inactive@example.com',
        password: 'WrongPassword1',
      });
    expect(badPass.status).toBe(401);

    const inactiveRes = await agent
      .post('/login')
      .type('form')
      .send({
        _csrf: csrfToken,
        email: 'inactive@example.com',
        password: 'Password123',
      });
    expect(inactiveRes.status).toBe(403);
    expect(inactiveRes.text).toContain('deactivated');
  });

  it('allows same-origin browser Origin on POST /register and renders 403 with appName for disallowed cross-origin requests', async () => {
    const agent = request.agent(app);
    const getRes = await agent.get('/register').set('Host', '127.0.0.1:3000');
    const csrfToken = extractCsrfToken(getRes.text);

    // Same-origin POST (e.g. browser on 127.0.0.1:3000) succeeds
    const sameOriginRes = await agent
      .post('/register')
      .set('Host', '127.0.0.1:3000')
      .set('Origin', 'http://127.0.0.1:3000')
      .type('form')
      .send({
        _csrf: csrfToken,
        name: 'Localhost User',
        email: 'sameorigin@example.com',
        phone: '+15550123456',
        password: 'Password123',
        confirmPassword: 'Password123',
      });
    expect(sameOriginRes.status).toBe(302);
    expect(sameOriginRes.headers.location).toBe('/login?registered=1');

    // Disallowed cross-origin API request returns 403 JSON without leaking stack
    const crossOriginApiRes = await request(app)
      .post('/api/auth/register')
      .set('Host', '127.0.0.1:3000')
      .set('Origin', 'https://evil.example.com')
      .send({
        name: 'Evil User',
        email: 'evil@example.com',
        phone: '+15550123457',
        password: 'Password123',
      });
    expect(crossOriginApiRes.status).toBe(403);
    expect(crossOriginApiRes.body.message).toContain('CORS policy');
  });
});
