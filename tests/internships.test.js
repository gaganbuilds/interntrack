const request = require('supertest');
const createApp = require('../app');
const User = require('../models/User');
const Internship = require('../models/Internship');
const { ROLES, INTERNSHIP_STATUSES } = require('../config/constants');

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

function futureDate(daysAhead) {
  return new Date(Date.now() + daysAhead * 86400000).toISOString().slice(0, 10);
}

describe('Internship Management & Public Discovery', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('allows ADMIN to create, edit, publish, close, and delete draft internships while blocking non-admins', async () => {
    await User.create([
      {
        name: 'Admin Int',
        email: 'admin.int@example.com',
        phone: '+15551110011',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'Intern Int',
        email: 'intern.int@example.com',
        phone: '+15551110012',
        password: 'Password123',
        role: ROLES.INTERN,
      },
    ]);

    const internAgent = await loginAs(app, 'intern.int@example.com', 'Password123');
    expect((await internAgent.get('/admin/internships')).status).toBe(403);
    expect((await internAgent.get('/admin/internships/create')).status).toBe(403);

    const adminAgent = await loginAs(app, 'admin.int@example.com', 'Password123');
    const createPage = await adminAgent.get('/admin/internships/create');
    expect(createPage.status).toBe(200);
    const csrfToken = extractCsrfToken(createPage.text);

    // Create draft internship
    const createRes = await adminAgent
      .post('/admin/internships')
      .type('form')
      .send({
        _csrf: csrfToken,
        title: 'Backend Node.js Intern',
        shortDescription: 'Build scalable REST APIs with Express and MongoDB.',
        description: 'Work alongside senior engineers to build and test backend services.',
        domain: 'Software Engineering',
        category: 'Backend',
        requiredSkills: 'Node.js, Express, MongoDB',
        eligibility: 'Final year CS students',
        duration: '12 weeks',
        workMode: 'REMOTE',
        location: 'Remote',
        stipendType: 'PAID',
        stipend: '15000',
        totalSeats: '3',
        applicationDeadline: futureDate(10),
        startDate: futureDate(15),
        endDate: futureDate(95),
      });

    expect(createRes.status).toBe(302);
    const created = await Internship.findOne({ title: 'Backend Node.js Intern' });
    expect(created).toBeTruthy();
    expect(created.status).toBe(INTERNSHIP_STATUSES.DRAFT);

    // Draft is NOT publicly visible
    const publicBefore = await request(app).get(`/internships/${created.slug}`);
    expect(publicBefore.status).toBe(404);

    // Edit internship
    const detailPage = await adminAgent.get(`/admin/internships/${created._id}`);
    const detailCsrf = extractCsrfToken(detailPage.text);
    const editRes = await adminAgent
      .post(`/admin/internships/${created._id}/update`)
      .type('form')
      .send({
        _csrf: detailCsrf,
        title: 'Backend Node.js Intern Updated',
        shortDescription: 'Updated short description.',
        description: 'Updated full description with more than twenty characters.',
        domain: 'Software Engineering',
        category: 'Backend',
        requiredSkills: 'Node.js, MongoDB',
        eligibility: 'CS Students',
        duration: '12 weeks',
        workMode: 'HYBRID',
        location: 'Bengaluru',
        stipendType: 'PAID',
        stipend: '18000',
        totalSeats: '4',
        applicationDeadline: futureDate(10),
        startDate: futureDate(15),
        endDate: futureDate(95),
      });
    expect(editRes.status).toBe(302);

    const updated = await Internship.findById(created._id);
    expect(updated.title).toBe('Backend Node.js Intern Updated');
    expect(updated.workMode).toBe('HYBRID');

    // Publish
    await adminAgent
      .post(`/admin/internships/${created._id}/publish`)
      .type('form')
      .send({ _csrf: detailCsrf });
    const published = await Internship.findById(created._id);
    expect(published.status).toBe(INTERNSHIP_STATUSES.PUBLISHED);

    // Public can now browse it
    const publicAfter = await request(app).get(`/internships/${published.slug}`);
    expect(publicAfter.status).toBe(200);
    expect(publicAfter.text).toContain('Backend Node.js Intern Updated');

    // Close
    await adminAgent
      .post(`/admin/internships/${created._id}/close`)
      .type('form')
      .send({ _csrf: detailCsrf });
    const closed = await Internship.findById(created._id);
    expect(closed.status).toBe(INTERNSHIP_STATUSES.CLOSED);

    // Separate draft can be deleted
    const draft2 = await Internship.create({
      title: 'Temp Draft',
      slug: 'temp-draft',
      shortDescription: 'Temporary draft internship.',
      description: 'Temporary draft internship description over twenty chars.',
      domain: 'Design',
      category: 'UI/UX',
      eligibility: 'Design students',
      duration: '8 weeks',
      workMode: 'REMOTE',
      location: 'Remote',
      stipendType: 'UNPAID',
      stipend: 0,
      totalSeats: 2,
      applicationDeadline: futureDate(5),
      startDate: futureDate(10),
      endDate: futureDate(60),
      status: INTERNSHIP_STATUSES.DRAFT,
      createdBy: (await User.findOne({ role: ROLES.ADMIN }))._id,
    });
    await adminAgent
      .post(`/admin/internships/${draft2._id}/delete`)
      .type('form')
      .send({ _csrf: detailCsrf });
    expect(await Internship.findById(draft2._id)).toBeNull();
  });

  it('supports search, domain/workMode/stipendType filters, pagination, and REST API CRUD', async () => {
    const admin = await User.create({
      name: 'API Admin',
      email: 'api.admin.int@example.com',
      phone: '+15551110099',
      password: 'Password123',
      role: ROLES.ADMIN,
    });

    await Internship.create([
      {
        title: 'Cloud DevOps Intern',
        slug: 'cloud-devops-intern',
        shortDescription: 'Automate CI/CD pipelines.',
        description: 'Build and maintain CI/CD pipelines and Kubernetes deployments.',
        domain: 'Cloud',
        category: 'DevOps',
        eligibility: 'B.Tech',
        duration: '10 weeks',
        workMode: 'REMOTE',
        location: 'Remote',
        stipendType: 'PAID',
        stipend: 20000,
        totalSeats: 2,
        applicationDeadline: futureDate(10),
        startDate: futureDate(15),
        endDate: futureDate(80),
        status: INTERNSHIP_STATUSES.PUBLISHED,
        createdBy: admin._id,
      },
      {
        title: 'Product Design Intern',
        slug: 'product-design-intern',
        shortDescription: 'Design enterprise interfaces.',
        description: 'Create wireframes and accessible components in Figma.',
        domain: 'Design',
        category: 'UI/UX',
        eligibility: 'B.Des',
        duration: '8 weeks',
        workMode: 'ONSITE',
        location: 'Mumbai',
        stipendType: 'UNPAID',
        stipend: 0,
        totalSeats: 2,
        applicationDeadline: futureDate(10),
        startDate: futureDate(15),
        endDate: futureDate(70),
        status: INTERNSHIP_STATUSES.PUBLISHED,
        createdBy: admin._id,
      },
      {
        title: 'Hidden Draft Intern',
        slug: 'hidden-draft-intern',
        shortDescription: 'Should not appear publicly.',
        description: 'Draft internship that must not be listed publicly.',
        domain: 'Cloud',
        category: 'SRE',
        eligibility: 'Any',
        duration: '8 weeks',
        workMode: 'REMOTE',
        location: 'Remote',
        stipendType: 'PAID',
        stipend: 10000,
        totalSeats: 2,
        applicationDeadline: futureDate(10),
        startDate: futureDate(15),
        endDate: futureDate(70),
        status: INTERNSHIP_STATUSES.DRAFT,
        createdBy: admin._id,
      },
    ]);

    const filtered = await request(app).get('/internships?search=DevOps&domain=Cloud&workMode=REMOTE&stipendType=PAID');
    expect(filtered.status).toBe(200);
    expect(filtered.text).toContain('Cloud DevOps Intern');
    expect(filtered.text).not.toContain('Product Design Intern');
    expect(filtered.text).not.toContain('Hidden Draft Intern');

    // REST API check
    const apiList = await request(app).get('/api/internships');
    expect(apiList.status).toBe(200);
    expect(apiList.body.data.internships.length).toBe(2);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'api.admin.int@example.com', password: 'Password123' });
    const token = loginRes.body.data.accessToken;

    const apiCreate = await request(app)
      .post('/api/internships')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'API Created Intern',
        shortDescription: 'Created via REST API.',
        description: 'Detailed description created via REST API endpoint.',
        domain: 'Data',
        category: 'Analytics',
        eligibility: 'Any graduate',
        duration: '6 weeks',
        workMode: 'REMOTE',
        location: 'Remote',
        stipendType: 'PAID',
        stipend: 12000,
        totalSeats: 3,
        applicationDeadline: futureDate(10),
        startDate: futureDate(15),
        endDate: futureDate(60),
      });
    expect(apiCreate.status).toBe(201);
    expect(apiCreate.body.data.internship.status).toBe(INTERNSHIP_STATUSES.DRAFT);
  });
});
