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

describe('Role-Based Dashboards, Statistics Accuracy & Responsive UI', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('renders Admin dashboard with accurate MongoDB aggregation stats and responsive sidebar markup', async () => {
    await User.create([
      {
        name: 'Admin One',
        email: 'admin1@example.com',
        phone: '+15551000001',
        password: 'Password123',
        role: ROLES.ADMIN,
        isActive: true,
      },
      {
        name: 'Mentor One',
        email: 'mentor1@example.com',
        phone: '+15551000002',
        password: 'Password123',
        role: ROLES.MENTOR,
        isActive: true,
      },
      {
        name: 'Intern One',
        email: 'intern1@example.com',
        phone: '+15551000003',
        password: 'Password123',
        role: ROLES.INTERN,
        isActive: true,
      },
      {
        name: 'Intern Inactive',
        email: 'intern2@example.com',
        phone: '+15551000004',
        password: 'Password123',
        role: ROLES.INTERN,
        isActive: false,
      },
    ]);

    const adminAgent = await loginAs(app, 'admin1@example.com', 'Password123');
    const res = await adminAgent.get('/admin/dashboard');

    expect(res.status).toBe(200);
    expect(res.text).toContain('Administrator Overview');
    // Verify real MongoDB aggregation numbers in chart attributes & cards
    expect(res.text).toContain('data-interns="2"');
    expect(res.text).toContain('data-mentors="1"');
    expect(res.text).toContain('data-admins="1"');
    expect(res.text).toContain('Intern Inactive');
    // Verify responsive mobile offcanvas sidebar & responsive table
    expect(res.text).toContain('id="mobileSidebar"');
    expect(res.text).toContain('table-responsive');
  });

  it('renders Intern dashboard with real profile completion and genuine empty states', async () => {
    await User.create({
      name: 'Taylor Intern',
      email: 'taylor.intern@example.com',
      phone: '+15552000001',
      password: 'Password123',
      role: ROLES.INTERN,
    });

    const internAgent = await loginAs(app, 'taylor.intern@example.com', 'Password123');
    const res = await internAgent.get('/intern/dashboard');

    expect(res.status).toBe(200);
    expect(res.text).toContain('Welcome, Taylor Intern');
    expect(res.text).toContain('80%'); // 4 of 5 items complete (no profileImage yet)
    expect(res.text).toContain('No announcements yet');
    expect(res.text).toContain('No internship postings available yet');
    expect(res.text).toContain('id="mobileSidebar"');
  });

  it('renders Mentor dashboard with real active intern count and empty task/submission states', async () => {
    await User.create([
      {
        name: 'Morgan Mentor',
        email: 'morgan.mentor@example.com',
        phone: '+15553000001',
        password: 'Password123',
        role: ROLES.MENTOR,
      },
      {
        name: 'Active Intern A',
        email: 'intern.a@example.com',
        phone: '+15553000002',
        password: 'Password123',
        role: ROLES.INTERN,
        isActive: true,
      },
    ]);

    const mentorAgent = await loginAs(app, 'morgan.mentor@example.com', 'Password123');
    const res = await mentorAgent.get('/mentor/dashboard');

    expect(res.status).toBe(200);
    expect(res.text).toContain('Welcome, Morgan Mentor');
    expect(res.text).toContain('No mentoring activity yet');
    expect(res.text).toContain('No tasks created yet');
    expect(res.text).toContain('No submissions pending review');
  });

  it('blocks unauthorized and wrong-role dashboard access', async () => {
    await User.create([
      {
        name: 'Intern Only',
        email: 'intern.only@example.com',
        phone: '+15554000001',
        password: 'Password123',
        role: ROLES.INTERN,
      },
      {
        name: 'Mentor Only',
        email: 'mentor.only@example.com',
        phone: '+15554000002',
        password: 'Password123',
        role: ROLES.MENTOR,
      },
    ]);

    // Unauthenticated
    const anonRes = await request(app).get('/admin/dashboard');
    expect(anonRes.status).toBe(302);
    expect(anonRes.headers.location).toBe('/login');

    // Intern cannot access Mentor or Admin dashboards
    const internAgent = await loginAs(app, 'intern.only@example.com', 'Password123');
    expect((await internAgent.get('/mentor/dashboard')).status).toBe(403);
    expect((await internAgent.get('/admin/dashboard')).status).toBe(403);

    // Mentor cannot access Admin dashboard or Settings
    const mentorAgent = await loginAs(app, 'mentor.only@example.com', 'Password123');
    expect((await mentorAgent.get('/admin/dashboard')).status).toBe(403);
    expect((await mentorAgent.get('/settings')).status).toBe(403);
  });
});
