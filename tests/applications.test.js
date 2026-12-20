const request = require('supertest');
const createApp = require('../app');
const User = require('../models/User');
const Internship = require('../models/Internship');
const Application = require('../models/Application');
const { removePrivateResume } = require('../middleware/resumeUploadMiddleware');
const {
  ROLES,
  INTERNSHIP_STATUSES,
  APPLICATION_STATUSES,
} = require('../config/constants');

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

const VALID_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');

function daysFromNow(days) {
  return new Date(Date.now() + days * 86400000);
}

describe('Application Submission, Resume Security, Review & Withdrawal', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('submits application with valid PDF, blocks duplicates/closed/expired/invalid resumes, and secures resume access', async () => {
    const [admin, intern1, intern2] = await User.create([
      {
        name: 'App Admin',
        email: 'app.admin@example.com',
        phone: '+15552220001',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'Applicant One',
        email: 'app.one@example.com',
        phone: '+15552220002',
        password: 'Password123',
        role: ROLES.INTERN,
      },
      {
        name: 'Applicant Two',
        email: 'app.two@example.com',
        phone: '+15552220003',
        password: 'Password123',
        role: ROLES.INTERN,
      },
    ]);

    const [openInternship, closedInternship, expiredInternship] = await Internship.create([
      {
        title: 'Open Backend Internship',
        slug: 'open-backend-internship',
        shortDescription: 'Open internship.',
        description: 'Open backend internship description for testing applications.',
        domain: 'Engineering',
        category: 'Backend',
        eligibility: 'CS',
        duration: '12 weeks',
        workMode: 'REMOTE',
        location: 'Remote',
        stipendType: 'PAID',
        stipend: 15000,
        totalSeats: 2,
        applicationDeadline: daysFromNow(10),
        startDate: daysFromNow(15),
        endDate: daysFromNow(90),
        status: INTERNSHIP_STATUSES.PUBLISHED,
        createdBy: admin._id,
      },
      {
        title: 'Closed Internship',
        slug: 'closed-internship',
        shortDescription: 'Closed internship.',
        description: 'Closed internship description for testing.',
        domain: 'Engineering',
        category: 'Backend',
        eligibility: 'CS',
        duration: '12 weeks',
        workMode: 'REMOTE',
        location: 'Remote',
        stipendType: 'UNPAID',
        stipend: 0,
        totalSeats: 2,
        applicationDeadline: daysFromNow(10),
        startDate: daysFromNow(15),
        endDate: daysFromNow(90),
        status: INTERNSHIP_STATUSES.CLOSED,
        createdBy: admin._id,
      },
      {
        title: 'Expired Internship',
        slug: 'expired-internship',
        shortDescription: 'Expired deadline.',
        description: 'Expired internship description for testing.',
        domain: 'Engineering',
        category: 'Backend',
        eligibility: 'CS',
        duration: '12 weeks',
        workMode: 'REMOTE',
        location: 'Remote',
        stipendType: 'UNPAID',
        stipend: 0,
        totalSeats: 2,
        applicationDeadline: daysFromNow(-2),
        startDate: daysFromNow(10),
        endDate: daysFromNow(90),
        status: INTERNSHIP_STATUSES.PUBLISHED,
        createdBy: admin._id,
      },
    ]);

    const intern1Agent = await loginAs(app, 'app.one@example.com', 'Password123');
    const detailPage = await intern1Agent.get(`/internships/${openInternship.slug}`);
    const csrfToken = extractCsrfToken(detailPage.text);

    // Reject fake PDF (invalid magic bytes)
    const fakePdfRes = await intern1Agent
      .post(`/internships/${openInternship._id}/apply`)
      .field('_csrf', csrfToken)
      .attach('resume', Buffer.from('not really a pdf'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    expect(fakePdfRes.status).toBe(302);
    expect(await Application.countDocuments({})).toBe(0);

    // Reject closed internship
    await intern1Agent
      .post(`/internships/${closedInternship._id}/apply`)
      .field('_csrf', csrfToken)
      .attach('resume', VALID_PDF_BUFFER, {
        filename: 'resume.pdf',
        contentType: 'application/pdf',
      });
    expect(await Application.countDocuments({ internship: closedInternship._id })).toBe(0);

    // Reject expired deadline
    await intern1Agent
      .post(`/internships/${expiredInternship._id}/apply`)
      .field('_csrf', csrfToken)
      .attach('resume', VALID_PDF_BUFFER, {
        filename: 'resume.pdf',
        contentType: 'application/pdf',
      });
    expect(await Application.countDocuments({ internship: expiredInternship._id })).toBe(0);

    // Valid submission
    const applyRes = await intern1Agent
      .post(`/internships/${openInternship._id}/apply`)
      .field('_csrf', csrfToken)
      .field('relevantSkills', 'Node.js, MongoDB')
      .field('coverLetter', 'Excited to contribute.')
      .attach('resume', VALID_PDF_BUFFER, {
        filename: 'my-resume.pdf',
        contentType: 'application/pdf',
      });

    expect(applyRes.status).toBe(302);
    const createdApp = await Application.findOne({
      applicant: intern1._id,
      internship: openInternship._id,
    });
    expect(createdApp).toBeTruthy();
    expect(createdApp.status).toBe(APPLICATION_STATUSES.SUBMITTED);

    // Duplicate application rejected
    await intern1Agent
      .post(`/internships/${openInternship._id}/apply`)
      .field('_csrf', csrfToken)
      .attach('resume', VALID_PDF_BUFFER, {
        filename: 'dup.pdf',
        contentType: 'application/pdf',
      });
    expect(await Application.countDocuments({ applicant: intern1._id })).toBe(1);

    // Another intern cannot view application or download resume
    const intern2Agent = await loginAs(app, 'app.two@example.com', 'Password123');
    expect((await intern2Agent.get(`/intern/applications/${createdApp._id}`)).status).toBe(403);
    expect((await intern2Agent.get(`/applications/${createdApp._id}/resume`)).status).toBe(403);

    // Applicant and Admin can download resume
    expect((await intern1Agent.get(`/applications/${createdApp._id}/resume`)).status).toBe(200);
    const adminAgent = await loginAs(app, 'app.admin@example.com', 'Password123');
    expect((await adminAgent.get(`/applications/${createdApp._id}/resume`)).status).toBe(200);

    removePrivateResume(createdApp.resume);
  });

  it('enforces valid status transitions, admin review, and intern withdrawal rules', async () => {
    const [admin, intern] = await User.create([
      {
        name: 'Review Admin',
        email: 'rev.admin@example.com',
        phone: '+15553330001',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'Review Intern',
        email: 'rev.intern@example.com',
        phone: '+15553330002',
        password: 'Password123',
        role: ROLES.INTERN,
      },
    ]);

    const internship = await Internship.create({
      title: 'Reviewable Internship',
      slug: 'reviewable-internship',
      shortDescription: 'Reviewable.',
      description: 'Reviewable internship description for workflow testing.',
      domain: 'Engineering',
      category: 'Fullstack',
      eligibility: 'CS',
      duration: '8 weeks',
      workMode: 'REMOTE',
      location: 'Remote',
      stipendType: 'PAID',
      stipend: 10000,
      totalSeats: 2,
      applicationDeadline: daysFromNow(10),
      startDate: daysFromNow(15),
      endDate: daysFromNow(70),
      status: INTERNSHIP_STATUSES.PUBLISHED,
      createdBy: admin._id,
    });

    const internLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rev.intern@example.com', password: 'Password123' });
    const internToken = internLogin.body.data.accessToken;

    const apiApply = await request(app)
      .post(`/api/internships/${internship._id}/apply`)
      .set('Authorization', `Bearer ${internToken}`)
      .field('coverLetter', 'API cover letter')
      .attach('resume', VALID_PDF_BUFFER, {
        filename: 'api-resume.pdf',
        contentType: 'application/pdf',
      });
    expect(apiApply.status).toBe(201);
    const appId = apiApply.body.data.application._id;

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rev.admin@example.com', password: 'Password123' });
    const adminToken = adminLogin.body.data.accessToken;

    // Invalid jump: SUBMITTED -> ACCEPTED must be rejected
    const invalidJump = await request(app)
      .patch(`/api/admin/applications/${appId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: APPLICATION_STATUSES.ACCEPTED });
    expect(invalidJump.status).toBe(400);

    // Valid: SUBMITTED -> UNDER_REVIEW -> SHORTLISTED -> REJECTED
    const r1 = await request(app)
      .patch(`/api/admin/applications/${appId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: APPLICATION_STATUSES.UNDER_REVIEW, adminRemarks: 'Initial screen' });
    expect(r1.status).toBe(200);

    const r2 = await request(app)
      .patch(`/api/admin/applications/${appId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: APPLICATION_STATUSES.SHORTLISTED, adminRemarks: 'Strong skills' });
    expect(r2.status).toBe(200);

    const r3 = await request(app)
      .patch(`/api/admin/applications/${appId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: APPLICATION_STATUSES.REJECTED, adminRemarks: 'Position filled' });
    expect(r3.status).toBe(200);

    // Intern cannot withdraw a REJECTED application
    const internAgent = await loginAs(app, 'rev.intern@example.com', 'Password123');
    const appPage = await internAgent.get(`/intern/applications/${appId}`);
    expect(appPage.status).toBe(200);
    expect(appPage.text).toContain('REJECTED');

    const csrfToken = extractCsrfToken(appPage.text);
    await internAgent
      .post(`/intern/applications/${appId}/withdraw`)
      .type('form')
      .send({ _csrf: csrfToken });

    const stillRejected = await Application.findById(appId);
    expect(stillRejected.status).toBe(APPLICATION_STATUSES.REJECTED);

    removePrivateResume(stillRejected.resume);
  });
});
