const fs = require('fs');
const request = require('supertest');
const createApp = require('../app');
const User = require('../models/User');
const Internship = require('../models/Internship');
const InternshipEnrollment = require('../models/InternshipEnrollment');
const InternshipTask = require('../models/InternshipTask');
const TaskSubmission = require('../models/TaskSubmission');
const TaskEvaluation = require('../models/TaskEvaluation');
const Certificate = require('../models/Certificate');
const certificateService = require('../services/certificateService');
const {
  ROLES,
  INTERNSHIP_STATUSES,
  ENROLLMENT_STATUSES,
  TASK_STATUSES,
  SUBMISSION_STATUSES,
  EVALUATION_RESULTS,
  CERTIFICATE_STATUSES,
} = require('../config/constants');

function daysFromNow(days) {
  return new Date(Date.now() + days * 86400000);
}

describe('Certificate Eligibility, PDF Generation, Revocation & Public Verification', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('enforces eligibility, generates PDF certificate, prevents duplicates, supports revocation, and serves public verification', async () => {
    const [admin, intern, otherIntern] = await User.create([
      {
        name: 'Cert Admin',
        email: 'cert.admin@example.com',
        phone: '+15555010001',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'Cert Intern',
        email: 'cert.intern@example.com',
        phone: '+15555010002',
        password: 'Password123',
        role: ROLES.INTERN,
      },
      {
        name: 'Other Intern',
        email: 'cert.other@example.com',
        phone: '+15555010003',
        password: 'Password123',
        role: ROLES.INTERN,
      },
    ]);

    const internship = await Internship.create({
      title: 'Fullstack Engineering Internship',
      slug: 'fullstack-eng-cert',
      shortDescription: 'Fullstack.',
      description: 'Fullstack internship for certificate eligibility testing.',
      domain: 'Engineering',
      category: 'Fullstack',
      requiredSkills: ['Node.js', 'MongoDB', 'Bootstrap'],
      eligibility: 'CS',
      duration: '12 weeks',
      workMode: 'REMOTE',
      location: 'Remote',
      stipendType: 'PAID',
      stipend: 15000,
      totalSeats: 5,
      occupiedSeats: 1,
      applicationDeadline: daysFromNow(-30),
      startDate: daysFromNow(-90),
      endDate: daysFromNow(-1),
      status: INTERNSHIP_STATUSES.PUBLISHED, // not COMPLETED yet
      createdBy: admin._id,
    });

    const enrollment = await InternshipEnrollment.create({
      intern: intern._id,
      internship: internship._id,
      application: admin._id,
      enrollmentStatus: ENROLLMENT_STATUSES.ACTIVE,
      startDate: daysFromNow(-90),
      endDate: daysFromNow(-1),
    });

    const task = await InternshipTask.create({
      internship: internship._id,
      title: 'Capstone Project',
      description: 'Build final capstone.',
      assignedInterns: [intern._id],
      assignedBy: admin._id,
      dueDate: daysFromNow(-5),
      status: TASK_STATUSES.CLOSED,
    });

    const submission = await TaskSubmission.create({
      task: task._id,
      intern: intern._id,
      submissionText: 'Capstone done.',
      status: SUBMISSION_STATUSES.APPROVED,
    });

    // Ineligible before internship COMPLETED and before evaluation
    const check1 = await certificateService.checkInternEligibility(enrollment._id);
    expect(check1.eligible).toBe(false);

    // Complete internship and add evaluation
    await Internship.updateOne({ _id: internship._id }, { $set: { status: INTERNSHIP_STATUSES.COMPLETED } });
    await TaskEvaluation.create({
      task: task._id,
      submission: submission._id,
      intern: intern._id,
      evaluator: admin._id,
      score: 94,
      maxScore: 100,
      result: EVALUATION_RESULTS.PASS,
      overallFeedback: 'Outstanding capstone!',
    });

    const check2 = await certificateService.checkInternEligibility(enrollment._id);
    expect(check2.eligible).toBe(true);
    expect(check2.grade).toBe('A+');

    // Issue certificate
    const cert = await certificateService.issueCertificate(enrollment._id, admin);
    expect(cert.status).toBe(CERTIFICATE_STATUSES.ISSUED);
    expect(fs.existsSync(cert.pdfPath)).toBe(true);
    expect(fs.readFileSync(cert.pdfPath).slice(0, 5).toString('ascii')).toBe('%PDF-');

    // Duplicate issuance prevented
    await expect(certificateService.issueCertificate(enrollment._id, admin)).rejects.toThrow(
      'already been issued'
    );

    const loginToken = async (email) => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'Password123' });
      return res.body.data.accessToken;
    };

    const internToken = await loginToken('cert.intern@example.com');
    const otherToken = await loginToken('cert.other@example.com');
    const adminToken = await loginToken('cert.admin@example.com');

    // Intern downloads own PDF; other intern blocked
    expect(
      (
        await request(app)
          .get(`/api/certificates/${cert._id}/download`)
          .set('Authorization', `Bearer ${internToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/certificates/${cert._id}/download`)
          .set('Authorization', `Bearer ${otherToken}`)
      ).status
    ).toBe(403);

    // Public verification shows non-sensitive details only
    const verifyRes = await request(app).get(`/api/certificates/verify/${cert.certificateId}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verification.valid).toBe(true);
    expect(verifyRes.body.data.verification.internName).toBe('Cert Intern');
    expect(verifyRes.body.data.verification.email).toBeUndefined();

    // Admin revokes certificate
    const revokeRes = await request(app)
      .post(`/api/admin/certificates/${cert._id}/revoke`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Audit test revocation' });
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.data.certificate.status).toBe(CERTIFICATE_STATUSES.REVOKED);

    // Public verification clearly shows revoked
    const verifyAfterRevoke = await request(app).get(`/certificates/verify/${cert.certificateId}`);
    expect(verifyAfterRevoke.status).toBe(200);
    expect(verifyAfterRevoke.text).toContain('REVOKED');

    // Cleanup generated test PDF
    if (fs.existsSync(cert.pdfPath)) {
      fs.unlinkSync(cert.pdfPath);
    }
  });
});
