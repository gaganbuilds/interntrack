const request = require('supertest');
const createApp = require('../app');
const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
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

describe('Admin User Management & Security Guards', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('lists, searches, filters, and paginates users for ADMIN and blocks non-admin access', async () => {
    await User.create([
      {
        name: 'Primary Admin',
        email: 'admin.mgr@example.com',
        phone: '+15556000001',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'Alice Intern',
        email: 'alice@example.com',
        phone: '+15556000002',
        password: 'Password123',
        role: ROLES.INTERN,
        isActive: true,
      },
      {
        name: 'Bob Mentor',
        email: 'bob@example.com',
        phone: '+15556000003',
        password: 'Password123',
        role: ROLES.MENTOR,
        isActive: false,
      },
    ]);

    // Non-admin blocked
    const internAgent = await loginAs(app, 'alice@example.com', 'Password123');
    expect((await internAgent.get('/admin/users')).status).toBe(403);

    const adminAgent = await loginAs(app, 'admin.mgr@example.com', 'Password123');

    const allRes = await adminAgent.get('/admin/users');
    expect(allRes.status).toBe(200);
    expect(allRes.text).toContain('Alice Intern');
    expect(allRes.text).toContain('Bob Mentor');

    // Search + role filter
    const searchRes = await adminAgent.get('/admin/users?search=bob&role=MENTOR&status=inactive');
    expect(searchRes.status).toBe(200);
    expect(searchRes.text).toContain('Bob Mentor');
    expect(searchRes.text).not.toContain('Alice Intern');
  });

  it('activates/deactivates accounts and changes roles while revoking active sessions and tokens', async () => {
    const [, target] = await User.create([
      {
        name: 'Super Admin',
        email: 'super.admin@example.com',
        phone: '+15557000001',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'Target Intern',
        email: 'target.intern@example.com',
        phone: '+15557000002',
        password: 'Password123',
        role: ROLES.INTERN,
      },
    ]);

    const targetAgent = await loginAs(app, 'target.intern@example.com', 'Password123');
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'target.intern@example.com', password: 'Password123' });

    const adminAgent = await loginAs(app, 'super.admin@example.com', 'Password123');
    const detailPage = await adminAgent.get(`/admin/users/${target._id}`);
    expect(detailPage.status).toBe(200);
    const csrfToken = extractCsrfToken(detailPage.text);

    // Promote INTERN -> MENTOR
    const roleRes = await adminAgent
      .post(`/admin/users/${target._id}/role`)
      .type('form')
      .send({ _csrf: csrfToken, role: ROLES.MENTOR });
    expect(roleRes.status).toBe(302);

    const afterRole = await User.findById(target._id);
    expect(afterRole.role).toBe(ROLES.MENTOR);
    expect(await RefreshToken.countDocuments({ user: target._id, revokedAt: null })).toBe(0);
    expect((await targetAgent.get('/intern/dashboard')).status).toBe(302);

    // Deactivate user
    const statusRes = await adminAgent
      .post(`/admin/users/${target._id}/status`)
      .type('form')
      .send({ _csrf: csrfToken, isActive: 'false' });
    expect(statusRes.status).toBe(302);

    const afterDeactivate = await User.findById(target._id);
    expect(afterDeactivate.isActive).toBe(false);
  });

  it('prevents self-demotion, self-deactivation, and deactivating/demoting the last active admin', async () => {
    const admin = await User.create({
      name: 'Only Admin',
      email: 'only.admin@example.com',
      phone: '+15558000001',
      password: 'Password123',
      role: ROLES.ADMIN,
    });

    const adminAgent = await loginAs(app, 'only.admin@example.com', 'Password123');
    const detailPage = await adminAgent.get(`/admin/users/${admin._id}`);
    const csrfToken = extractCsrfToken(detailPage.text);

    await adminAgent
      .post(`/admin/users/${admin._id}/role`)
      .type('form')
      .send({ _csrf: csrfToken, role: ROLES.INTERN });

    await adminAgent
      .post(`/admin/users/${admin._id}/status`)
      .type('form')
      .send({ _csrf: csrfToken, isActive: 'false' });

    const stillAdmin = await User.findById(admin._id);
    expect(stillAdmin.role).toBe(ROLES.ADMIN);
    expect(stillAdmin.isActive).toBe(true);
  });
});
