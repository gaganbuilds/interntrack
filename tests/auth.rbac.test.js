const request = require('supertest');
const createApp = require('../app');
const User = require('../models/User');
const { ROLES } = require('../config/constants');

function extractCsrfToken(html) {
  const match = html.match(/name="_csrf"\s+value="([^"]+)"/);
  return match ? match[1] : '';
}

async function loginAs(app, email, password) {
  const agent = request.agent(app);
  const loginPage = await agent.get('/login');
  const csrfToken = extractCsrfToken(loginPage.text);
  await agent
    .post('/login')
    .type('form')
    .send({ _csrf: csrfToken, email, password });
  return agent;
}

describe('Role-Based Access Control & Error Handling', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('enforces role-based access restrictions across INTERN, MENTOR, and ADMIN dashboards', async () => {
    await User.create([
      {
        name: 'Intern User',
        email: 'role.intern@example.com',
        phone: '+15551110001',
        password: 'Password123',
        role: ROLES.INTERN,
      },
      {
        name: 'Mentor User',
        email: 'role.mentor@example.com',
        phone: '+15551110002',
        password: 'Password123',
        role: ROLES.MENTOR,
      },
      {
        name: 'Admin User',
        email: 'role.admin@example.com',
        phone: '+15551110003',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
    ]);

    const internAgent = await loginAs(app, 'role.intern@example.com', 'Password123');
    expect((await internAgent.get('/dashboard/intern')).status).toBe(200);
    expect((await internAgent.get('/dashboard/mentor')).status).toBe(403);
    expect((await internAgent.get('/dashboard/admin')).status).toBe(403);

    const mentorAgent = await loginAs(app, 'role.mentor@example.com', 'Password123');
    expect((await mentorAgent.get('/dashboard/mentor')).status).toBe(200);
    expect((await mentorAgent.get('/dashboard/admin')).status).toBe(403);

    const adminAgent = await loginAs(app, 'role.admin@example.com', 'Password123');
    expect((await adminAgent.get('/dashboard/admin')).status).toBe(200);
    expect((await adminAgent.get('/dashboard/mentor')).status).toBe(200);
    expect((await adminAgent.get('/dashboard/intern')).status).toBe(200);
  });

  it('returns 404 page for unknown HTML routes and 404 JSON for unknown API routes', async () => {
    const htmlRes = await request(app).get('/does-not-exist');
    expect(htmlRes.status).toBe(404);
    expect(htmlRes.text).toContain('404');

    const apiRes = await request(app).get('/api/does-not-exist');
    expect(apiRes.status).toBe(404);
    expect(apiRes.body.success).toBe(false);
  });
});
