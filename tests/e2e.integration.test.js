const fs = require('fs');
const request = require('supertest');
const createApp = require('../app');
const User = require('../models/User');
const Internship = require('../models/Internship');
const Application = require('../models/Application');
const InternshipEnrollment = require('../models/InternshipEnrollment');
const enrollmentService = require('../services/enrollmentService');
const { removePrivateResume } = require('../middleware/resumeUploadMiddleware');
const { removePrivateFiles } = require('../middleware/submissionUploadMiddleware');
const {
  ROLES,
  INTERNSHIP_STATUSES,
  APPLICATION_STATUSES,
  TASK_STATUSES,
  SUBMISSION_STATUSES,
  EVALUATION_RESULTS,
} = require('../config/constants');

const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');

function daysFromNow(days) {
  return new Date(Date.now() + days * 86400000);
}

describe('End-to-End Cross-Module Integration & Security Audit', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('executes complete ADMIN -> INTERN -> MENTOR -> CERTIFICATE lifecycle and verifies data integrity', async () => {
    const [admin, mentor] = await User.create([
      {
        name: 'E2E Admin',
        email: 'e2e.admin@example.com',
        phone: '+15559000001',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'E2E Mentor',
        email: 'e2e.mentor@example.com',
        phone: '+15559000002',
        password: 'Password123',
        role: ROLES.MENTOR,
      },
    ]);

    // Register intern via public API
    const regRes = await request(app).post('/api/auth/register').send({
      name: 'E2E Intern',
      email: 'e2e.intern@example.com',
      phone: '+15559000003',
      password: 'Password123',
    });
    expect(regRes.status).toBe(201);

    const loginToken = async (email) => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'Password123' });
      return res.body.data.accessToken;
    };

    const adminToken = await loginToken('e2e.admin@example.com');
    const mentorToken = await loginToken('e2e.mentor@example.com');
    const internToken = await loginToken('e2e.intern@example.com');

    // 1. Health check reports connected DB
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.database).toBe('connected');

    // 2. Admin creates & publishes internship
    const createInt = await request(app)
      .post('/api/internships')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'E2E Systems Internship',
        shortDescription: 'End-to-end verification program.',
        description: 'Full lifecycle integration testing for InternTrack platform.',
        domain: 'Engineering',
        category: 'Systems',
        requiredSkills: 'Node.js, MongoDB',
        eligibility: 'CS',
        duration: '8 weeks',
        workMode: 'REMOTE',
        location: 'Remote',
        stipendType: 'PAID',
        stipend: 20000,
        totalSeats: 2,
        applicationDeadline: daysFromNow(10).toISOString(),
        startDate: daysFromNow(1).toISOString(),
        endDate: daysFromNow(60).toISOString(),
      });
    expect(createInt.status).toBe(201);
    const internshipId = createInt.body.data.internship._id;

    await Internship.updateOne(
      { _id: internshipId },
      { $set: { status: INTERNSHIP_STATUSES.PUBLISHED } }
    );

    // 3. Intern applies with PDF resume
    const applyRes = await request(app)
      .post(`/api/internships/${internshipId}/apply`)
      .set('Authorization', `Bearer ${internToken}`)
      .field('coverLetter', 'Ready to build!')
      .attach('resume', VALID_PDF, { filename: 'e2e-resume.pdf', contentType: 'application/pdf' });
    expect(applyRes.status).toBe(201);
    const appId = applyRes.body.data.application._id;

    // 4. Admin reviews -> UNDER_REVIEW -> ACCEPTED -> assigns Mentor
    await request(app)
      .patch(`/api/admin/applications/${appId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: APPLICATION_STATUSES.UNDER_REVIEW });

    const acceptRes = await request(app)
      .patch(`/api/admin/applications/${appId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: APPLICATION_STATUSES.ACCEPTED, adminRemarks: 'Accepted!' });
    expect(acceptRes.status).toBe(200);

    const assignMentorRes = await request(app)
      .patch(`/api/admin/applications/${appId}/assign-mentor`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ mentorId: mentor._id });
    expect(assignMentorRes.status).toBe(200);

    // Verify seat reconciliation shows 0 discrepancy
    const recon1 = await enrollmentService.reconcileInternshipSeats(internshipId);
    expect(recon1.recordedOccupiedSeats).toBe(1);
    expect(recon1.actualActiveEnrollments).toBe(1);
    expect(recon1.discrepancy).toBe(0);

    // 5. Mentor creates & publishes a task with attachment
    const internUser = await User.findOne({ email: 'e2e.intern@example.com' }).lean();
    const taskRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${mentorToken}`)
      .field('internship', internshipId)
      .field('title', 'E2E Deliverable')
      .field('description', 'Complete the end-to-end deliverable.')
      .field('dueDate', daysFromNow(5).toISOString())
      .field('status', TASK_STATUSES.PUBLISHED)
      .field('assignedInterns', String(internUser._id))
      .attach('attachments', VALID_PDF, { filename: 'spec.pdf', contentType: 'application/pdf' });
    expect(taskRes.status).toBe(201);
    const taskId = taskRes.body.data.task._id;
    const attachmentId = taskRes.body.data.task.attachments[0].fileId;

    // Intern downloads task attachment
    const dlAttach = await request(app)
      .get(`/api/tasks/${taskId}/attachments/${attachmentId}`)
      .set('Authorization', `Bearer ${internToken}`);
    expect(dlAttach.status).toBe(200);

    // 6. Intern submits work -> Mentor approves & evaluates
    const submitRes = await request(app)
      .post(`/api/tasks/${taskId}/submit`)
      .set('Authorization', `Bearer ${internToken}`)
      .field('submissionText', 'Delivered all modules.')
      .attach('submissionFiles', VALID_PDF, {
        filename: 'solution.pdf',
        contentType: 'application/pdf',
      });
    expect(submitRes.status).toBe(201);
    const subId = submitRes.body.data.submission._id;

    await request(app)
      .patch(`/api/submissions/${subId}/review`)
      .set('Authorization', `Bearer ${mentorToken}`)
      .send({ status: SUBMISSION_STATUSES.APPROVED, reviewRemarks: 'Approved' });

    await request(app)
      .post(`/api/submissions/${subId}/evaluate`)
      .set('Authorization', `Bearer ${mentorToken}`)
      .send({
        score: 95,
        maxScore: 100,
        result: EVALUATION_RESULTS.PASS,
        overallFeedback: 'Excellent work.',
      });

    // 7. Admin completes internship & issues certificate
    await Internship.updateOne(
      { _id: internshipId },
      { $set: { status: INTERNSHIP_STATUSES.COMPLETED } }
    );
    const enrollment = await InternshipEnrollment.findOne({ intern: internUser._id }).lean();
    const certificateService = require('../services/certificateService');
    const cert = await certificateService.issueCertificate(enrollment._id, admin);
    expect(cert.certificateId).toMatch(/^IT-CERT-/);

    // Public verify
    const verifyRes = await request(app).get(`/api/certificates/verify/${cert.certificateId}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verification.valid).toBe(true);

    // Cleanup private files created during E2E
    const savedApp = await Application.findById(appId).lean();
    removePrivateResume(savedApp.resume);
    removePrivateFiles(taskRes.body.data.task.attachments);
    removePrivateFiles(submitRes.body.data.submission.submissionFiles);
    if (fs.existsSync(cert.pdfPath)) fs.unlinkSync(cert.pdfPath);
  });

  it('prevents NoSQL operator injection, blocks direct static access to private_uploads, and handles concurrent withdrawal safely', async () => {
    const [admin, intern] = await User.create([
      {
        name: 'Sec Admin',
        email: 'sec.admin@example.com',
        phone: '+15559110001',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'Sec Intern',
        email: 'sec.intern@example.com',
        phone: '+15559110002',
        password: 'Password123',
        role: ROLES.INTERN,
      },
    ]);

    // NoSQL operator injection attempt on login
    const nosqlLogin = await request(app)
      .post('/api/auth/login')
      .send({
        email: { $ne: '' },
        password: { $ne: '' },
      });
    expect([401, 422]).toContain(nosqlLogin.status);

    // Private uploads directory is never served statically
    const staticProbe = await request(app).get('/private_uploads/resumes/anything.pdf');
    expect(staticProbe.status).toBe(404);

    // Concurrent double-withdrawal of an ACCEPTED application releases seat exactly once
    const internship = await Internship.create({
      title: 'Withdraw Concurrency Test',
      slug: 'withdraw-concurrency-test',
      shortDescription: 'Concurrency test.',
      description: 'Testing concurrent withdrawal seat release safety.',
      domain: 'Engineering',
      category: 'Backend',
      eligibility: 'CS',
      duration: '8 weeks',
      workMode: 'REMOTE',
      location: 'Remote',
      stipendType: 'UNPAID',
      stipend: 0,
      totalSeats: 2,
      occupiedSeats: 1,
      applicationDeadline: daysFromNow(10),
      startDate: daysFromNow(1),
      endDate: daysFromNow(60),
      status: INTERNSHIP_STATUSES.PUBLISHED,
      createdBy: admin._id,
    });

    const application = await Application.create({
      applicant: intern._id,
      internship: internship._id,
      resume: 'private_uploads/resumes/nonexistent.pdf',
      status: APPLICATION_STATUSES.ACCEPTED,
    });

    await InternshipEnrollment.create({
      intern: intern._id,
      internship: internship._id,
      application: application._id,
      enrollmentStatus: 'ACTIVE',
      startDate: daysFromNow(1),
      endDate: daysFromNow(60),
    });

    const applicationService = require('../services/applicationService');
    const results = await Promise.allSettled([
      applicationService.withdrawApplication(application._id, intern._id),
      applicationService.withdrawApplication(application._id, intern._id),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    const recon = await enrollmentService.reconcileInternshipSeats(internship._id);
    expect(recon.recordedOccupiedSeats).toBe(0);
    expect(recon.actualActiveEnrollments).toBe(0);
    expect(recon.discrepancy).toBe(0);
  });
});
