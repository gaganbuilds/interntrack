const request = require('supertest');
const createApp = require('../app');
const User = require('../models/User');
const Internship = require('../models/Internship');
const Application = require('../models/Application');
const InternshipEnrollment = require('../models/InternshipEnrollment');
const {
  ROLES,
  INTERNSHIP_STATUSES,
  APPLICATION_STATUSES,
  ENROLLMENT_STATUSES,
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

function daysFromNow(days) {
  return new Date(Date.now() + days * 86400000);
}

describe('Enrollment, Concurrency Seat Protection, Mentor Assignment & Dashboard Stats', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('creates enrollment on acceptance, enforces seat limits under concurrent acceptances, and supports mentor assignment', async () => {
    const [admin, activeMentor, inactiveMentor, intern1, intern2] = await User.create([
      {
        name: 'Enroll Admin',
        email: 'enroll.admin@example.com',
        phone: '+15554440001',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'Active Mentor',
        email: 'active.mentor@example.com',
        phone: '+15554440002',
        password: 'Password123',
        role: ROLES.MENTOR,
        isActive: true,
      },
      {
        name: 'Inactive Mentor',
        email: 'inactive.mentor@example.com',
        phone: '+15554440003',
        password: 'Password123',
        role: ROLES.MENTOR,
        isActive: false,
      },
      {
        name: 'Candidate One',
        email: 'cand1@example.com',
        phone: '+15554440004',
        password: 'Password123',
        role: ROLES.INTERN,
      },
      {
        name: 'Candidate Two',
        email: 'cand2@example.com',
        phone: '+15554440005',
        password: 'Password123',
        role: ROLES.INTERN,
      },
    ]);

    const internship = await Internship.create({
      title: 'Single Seat AI Intern',
      slug: 'single-seat-ai-intern',
      shortDescription: 'Only 1 seat available.',
      description: 'AI internship with strictly one seat to test concurrent capacity.',
      domain: 'AI',
      category: 'ML',
      eligibility: 'CS',
      duration: '12 weeks',
      workMode: 'REMOTE',
      location: 'Remote',
      stipendType: 'PAID',
      stipend: 25000,
      totalSeats: 1,
      occupiedSeats: 0,
      applicationDeadline: daysFromNow(10),
      startDate: daysFromNow(15),
      endDate: daysFromNow(90),
      status: INTERNSHIP_STATUSES.PUBLISHED,
      createdBy: admin._id,
    });

    const [app1, app2] = await Application.create([
      {
        applicant: intern1._id,
        internship: internship._id,
        resume: 'private_uploads/resumes/mock1.pdf',
        resumeOriginalName: 'mock1.pdf',
        status: APPLICATION_STATUSES.SHORTLISTED,
      },
      {
        applicant: intern2._id,
        internship: internship._id,
        resume: 'private_uploads/resumes/mock2.pdf',
        resumeOriginalName: 'mock2.pdf',
        status: APPLICATION_STATUSES.SHORTLISTED,
      },
    ]);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'enroll.admin@example.com', password: 'Password123' });
    const adminToken = adminLogin.body.data.accessToken;

    // Concurrent acceptance of both applicants when totalSeats === 1
    const [res1, res2] = await Promise.all([
      request(app)
        .patch(`/api/admin/applications/${app1._id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: APPLICATION_STATUSES.ACCEPTED, adminRemarks: 'Welcome' }),
      request(app)
        .patch(`/api/admin/applications/${app2._id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: APPLICATION_STATUSES.ACCEPTED, adminRemarks: 'Welcome' }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const refreshedInternship = await Internship.findById(internship._id);
    expect(refreshedInternship.occupiedSeats).toBe(1);
    expect(await InternshipEnrollment.countDocuments({ internship: internship._id })).toBe(1);

    const acceptedApp = res1.status === 200 ? app1 : app2;

    // Inactive mentor assignment rejected
    const badMentorRes = await request(app)
      .patch(`/api/admin/applications/${acceptedApp._id}/assign-mentor`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ mentorId: inactiveMentor._id });
    expect(badMentorRes.status).toBe(400);

    // Active mentor assignment succeeds
    const goodMentorRes = await request(app)
      .patch(`/api/admin/applications/${acceptedApp._id}/assign-mentor`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ mentorId: activeMentor._id });
    expect(goodMentorRes.status).toBe(200);

    const enrollment = await InternshipEnrollment.findOne({ application: acceptedApp._id });
    expect(enrollment.enrollmentStatus).toBe(ENROLLMENT_STATUSES.ACTIVE);
    expect(String(enrollment.mentor)).toBe(String(activeMentor._id));

    // Mentor dashboard & /mentor/interns reflect real assigned intern
    const mentorAgent = await loginAs(app, 'active.mentor@example.com', 'Password123');
    const mentorDash = await mentorAgent.get('/mentor/dashboard');
    expect(mentorDash.status).toBe(200);
    expect(mentorDash.text).toContain('Single Seat AI Intern');

    const mentorInterns = await mentorAgent.get('/mentor/interns');
    expect(mentorInterns.status).toBe(200);
    expect(mentorInterns.text).toContain('Single Seat AI Intern');

    // Admin & Intern dashboards reflect real stats
    const adminAgent = await loginAs(app, 'enroll.admin@example.com', 'Password123');
    const adminDash = await adminAgent.get('/admin/dashboard');
    expect(adminDash.status).toBe(200);
    expect(adminDash.text).toContain('Single Seat AI Intern');
  });
});
