const request = require('supertest');
const createApp = require('../app');
const User = require('../models/User');
const Internship = require('../models/Internship');
const Application = require('../models/Application');
const InternshipEnrollment = require('../models/InternshipEnrollment');
const InternshipTask = require('../models/InternshipTask');
const TaskSubmission = require('../models/TaskSubmission');
const Notification = require('../models/Notification');
const { removePrivateResume } = require('../middleware/resumeUploadMiddleware');
const { removePrivateFiles } = require('../middleware/submissionUploadMiddleware');
const {
  ROLES,
  INTERNSHIP_STATUSES,
  APPLICATION_STATUSES,
  ENROLLMENT_STATUSES,
  TASK_STATUSES,
  SUBMISSION_STATUSES,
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

const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');

function daysFromNow(days) {
  return new Date(Date.now() + days * 86400000);
}

describe('Accepted Application -> Enrollment -> Intern Dashboard & Tasks Workflow', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('executes full browser workflow: apply -> admin accept -> enrollment + notification -> intern dashboard My Internships -> internship detail -> task access & submit', async () => {
    const [admin, mentor, intern, otherIntern] = await User.create([
      {
        name: 'Workflow Admin',
        email: 'wf.admin@example.com',
        phone: '+15550010001',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'Workflow Mentor',
        email: 'wf.mentor@example.com',
        phone: '+15550010002',
        password: 'Password123',
        role: ROLES.MENTOR,
      },
      {
        name: 'Workflow Intern',
        email: 'wf.intern@example.com',
        phone: '+15550010003',
        password: 'Password123',
        role: ROLES.INTERN,
      },
      {
        name: 'Other Intern',
        email: 'wf.other@example.com',
        phone: '+15550010004',
        password: 'Password123',
        role: ROLES.INTERN,
      },
    ]);

    const internship = await Internship.create({
      title: 'Cloud Systems Internship',
      slug: 'cloud-systems-internship',
      shortDescription: 'Build resilient cloud services.',
      description: 'Comprehensive cloud systems internship with mentorship.',
      domain: 'Cloud Engineering',
      category: 'Backend',
      eligibility: 'CS / IT',
      duration: '12 weeks',
      workMode: 'REMOTE',
      location: 'Remote',
      stipendType: 'PAID',
      stipend: 20000,
      totalSeats: 2,
      occupiedSeats: 0,
      applicationDeadline: daysFromNow(10),
      startDate: daysFromNow(1),
      endDate: daysFromNow(90),
      status: INTERNSHIP_STATUSES.PUBLISHED,
      createdBy: admin._id,
      assignedMentor: mentor._id,
    });

    // 1. Intern applies for internship
    const internAgent = await loginAs(app, 'wf.intern@example.com', 'Password123');
    const detailPage = await internAgent.get(`/internships/${internship.slug}`);
    const applyRes = await internAgent
      .post(`/internships/${internship._id}/apply`)
      .field('_csrf', extractCsrfToken(detailPage.text))
      .field('coverLetter', 'Interested in cloud systems.')
      .attach('resume', VALID_PDF, { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(applyRes.status).toBe(302);

    const application = await Application.findOne({
      applicant: intern._id,
      internship: internship._id,
    });
    expect(application).toBeTruthy();

    // 2. Admin reviews and accepts application
    const adminAgent = await loginAs(app, 'wf.admin@example.com', 'Password123');
    const reviewPage = await adminAgent.get(`/admin/applications/${application._id}`);
    const adminCsrf = extractCsrfToken(reviewPage.text);

    await adminAgent
      .post(`/admin/applications/${application._id}/status`)
      .type('form')
      .send({ _csrf: adminCsrf, status: APPLICATION_STATUSES.UNDER_REVIEW, adminRemarks: 'Reviewing' });

    await adminAgent
      .post(`/admin/applications/${application._id}/status`)
      .type('form')
      .send({ _csrf: adminCsrf, status: APPLICATION_STATUSES.ACCEPTED, adminRemarks: 'Welcome!' });

    // 3. Enrollment record created in MongoDB, seat updated, and notification sent
    const enrollment = await InternshipEnrollment.findOne({
      intern: intern._id,
      internship: internship._id,
    });
    expect(enrollment).toBeTruthy();
    expect(enrollment.enrollmentStatus).toBe(ENROLLMENT_STATUSES.ACTIVE);
    expect(String(enrollment.application)).toBe(String(application._id));

    const updatedInternship = await Internship.findById(internship._id);
    expect(updatedInternship.occupiedSeats).toBe(1);

    const notif = await Notification.findOne({
      recipient: intern._id,
      relatedEntityId: enrollment._id,
    });
    expect(notif).toBeTruthy();
    expect(notif.title).toContain('Application Accepted');

    // Create & publish a task assigned to the enrolled intern
    const task = await InternshipTask.create({
      internship: internship._id,
      title: 'Week 1 Architecture Doc',
      description: 'Draft the system architecture document.',
      assignedInterns: [intern._id],
      assignedBy: admin._id,
      assignedMentor: mentor._id,
      dueDate: daysFromNow(7),
      priority: 'HIGH',
      status: TASK_STATUSES.PUBLISHED,
    });

    // 4 & 5. Candidate refreshes / logs in again -> sees My Internships & Available Tasks on dashboard
    const freshInternAgent = await loginAs(app, 'wf.intern@example.com', 'Password123');
    const dashRes = await freshInternAgent.get('/intern/dashboard');
    expect(dashRes.status).toBe(200);
    expect(dashRes.text).toContain('My Internships');
    expect(dashRes.text).toContain('Cloud Systems Internship');
    expect(dashRes.text).toContain('Workflow Mentor');
    expect(dashRes.text).toContain('Week 1 Architecture Doc');
    expect(dashRes.text).toContain(`/intern/internships/${enrollment._id}`);
    expect(dashRes.text).toContain(`/intern/tasks/${task._id}`);

    // 6. Candidate opens enrolled internship details (and another intern is blocked with 403)
    const enrolledDetail = await freshInternAgent.get(`/intern/internships/${enrollment._id}`);
    expect(enrolledDetail.status).toBe(200);
    expect(enrolledDetail.text).toContain('Cloud Systems Internship');
    expect(enrolledDetail.text).toContain('Week 1 Architecture Doc');

    const otherInternAgent = await loginAs(app, 'wf.other@example.com', 'Password123');
    const forbiddenDetail = await otherInternAgent.get(`/intern/internships/${enrollment._id}`);
    expect(forbiddenDetail.status).toBe(403);
    const otherDash = await otherInternAgent.get('/intern/dashboard');
    expect(otherDash.text).toContain('No enrolled internships yet');
    expect(otherDash.text).not.toContain(`/intern/internships/${enrollment._id}`);

    // 7 & 8. Candidate opens assigned task & submits work
    const taskPage = await freshInternAgent.get(`/intern/tasks/${task._id}`);
    expect(taskPage.status).toBe(200);
    const submitRes = await freshInternAgent
      .post(`/intern/tasks/${task._id}/submit`)
      .field('_csrf', extractCsrfToken(taskPage.text))
      .field('submissionText', 'Architecture doc completed.')
      .attach('submissionFiles', VALID_PDF, { filename: 'arch.pdf', contentType: 'application/pdf' });
    expect(submitRes.status).toBe(302);

    const sub = await TaskSubmission.findOne({ task: task._id, intern: intern._id });
    expect(sub).toBeTruthy();
    expect(sub.status).toBe(SUBMISSION_STATUSES.SUBMITTED);

    // 9. Repeated acceptance does not create duplicate enrollment records
    await adminAgent
      .post(`/admin/applications/${application._id}/status`)
      .type('form')
      .send({ _csrf: adminCsrf, status: APPLICATION_STATUSES.ACCEPTED });
    expect(await InternshipEnrollment.countDocuments({ intern: intern._id, internship: internship._id })).toBe(1);

    // Cleanup files
    removePrivateResume(application.resume);
    removePrivateFiles(sub.submissionFiles);
  });

  it('ensures rejected applications do not create enrollments and concurrent acceptance respects seat limits', async () => {
    const [admin, intern1, intern2, intern3] = await User.create([
      {
        name: 'Seat Admin',
        email: 'seat.admin@example.com',
        phone: '+15550020001',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'Seat Intern 1',
        email: 'seat.intern1@example.com',
        phone: '+15550020002',
        password: 'Password123',
        role: ROLES.INTERN,
      },
      {
        name: 'Seat Intern 2',
        email: 'seat.intern2@example.com',
        phone: '+15550020003',
        password: 'Password123',
        role: ROLES.INTERN,
      },
      {
        name: 'Seat Intern 3',
        email: 'seat.intern3@example.com',
        phone: '+15550020004',
        password: 'Password123',
        role: ROLES.INTERN,
      },
    ]);

    const internship = await Internship.create({
      title: '1-Seat Concurrency Internship',
      slug: 'one-seat-concurrency',
      shortDescription: 'Single seat.',
      description: 'Testing seat limits and rejection.',
      domain: 'Engineering',
      category: 'Backend',
      eligibility: 'CS',
      duration: '8 weeks',
      workMode: 'REMOTE',
      location: 'Remote',
      stipendType: 'UNPAID',
      stipend: 0,
      totalSeats: 1,
      occupiedSeats: 0,
      applicationDeadline: daysFromNow(10),
      startDate: daysFromNow(1),
      endDate: daysFromNow(60),
      status: INTERNSHIP_STATUSES.PUBLISHED,
      createdBy: admin._id,
    });

    const [app1, app2, app3] = await Application.create([
      {
        applicant: intern1._id,
        internship: internship._id,
        resume: 'private_uploads/resumes/a1.pdf',
        status: APPLICATION_STATUSES.UNDER_REVIEW,
      },
      {
        applicant: intern2._id,
        internship: internship._id,
        resume: 'private_uploads/resumes/a2.pdf',
        status: APPLICATION_STATUSES.UNDER_REVIEW,
      },
      {
        applicant: intern3._id,
        internship: internship._id,
        resume: 'private_uploads/resumes/a3.pdf',
        status: APPLICATION_STATUSES.UNDER_REVIEW,
      },
    ]);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'seat.admin@example.com', password: 'Password123' });
    const adminToken = adminLogin.body.data.accessToken;

    // Rejected application does NOT create enrollment
    const rejRes = await request(app)
      .patch(`/api/admin/applications/${app3._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: APPLICATION_STATUSES.REJECTED, adminRemarks: 'Not a fit' });
    expect(rejRes.status).toBe(200);
    expect(await InternshipEnrollment.countDocuments({ intern: intern3._id })).toBe(0);

    // Concurrent acceptance of app1 and app2 for 1 seat -> only 1 succeeds
    const [r1, r2] = await Promise.all([
      request(app)
        .patch(`/api/admin/applications/${app1._id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: APPLICATION_STATUSES.ACCEPTED }),
      request(app)
        .patch(`/api/admin/applications/${app2._id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: APPLICATION_STATUSES.ACCEPTED }),
    ]);

    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    expect(await InternshipEnrollment.countDocuments({ internship: internship._id })).toBe(1);
    const finalInt = await Internship.findById(internship._id);
    expect(finalInt.occupiedSeats).toBe(1);
  });
});
