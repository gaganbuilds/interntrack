const request = require('supertest');
const createApp = require('../app');
const User = require('../models/User');
const Internship = require('../models/Internship');
const InternshipTask = require('../models/InternshipTask');
const TaskSubmission = require('../models/TaskSubmission');
const { removePrivateFiles } = require('../middleware/submissionUploadMiddleware');
const {
  ROLES,
  INTERNSHIP_STATUSES,
  TASK_STATUSES,
  SUBMISSION_STATUSES,
} = require('../config/constants');

const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');

function daysFromNow(days) {
  return new Date(Date.now() + days * 86400000);
}

describe('Task Submissions, File Security, Deadlines & Resubmission', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('handles valid submission, duplicate prevention, private file permissions, resubmission, and lock after approval', async () => {
    const [admin, mentor, intern1, intern2] = await User.create([
      {
        name: 'Sub Admin',
        email: 'sub.admin@example.com',
        phone: '+15552010001',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'Sub Mentor',
        email: 'sub.mentor@example.com',
        phone: '+15552010002',
        password: 'Password123',
        role: ROLES.MENTOR,
      },
      {
        name: 'Sub Intern 1',
        email: 'sub.intern1@example.com',
        phone: '+15552010003',
        password: 'Password123',
        role: ROLES.INTERN,
      },
      {
        name: 'Sub Intern 2',
        email: 'sub.intern2@example.com',
        phone: '+15552010004',
        password: 'Password123',
        role: ROLES.INTERN,
      },
    ]);

    const internship = await Internship.create({
      title: 'Backend Sprint Internship',
      slug: 'backend-sprint-intern',
      shortDescription: 'Backend work.',
      description: 'Backend internship for testing task submissions.',
      domain: 'Engineering',
      category: 'Backend',
      eligibility: 'CS',
      duration: '8 weeks',
      workMode: 'REMOTE',
      location: 'Remote',
      stipendType: 'PAID',
      stipend: 10000,
      totalSeats: 3,
      applicationDeadline: daysFromNow(10),
      startDate: daysFromNow(1),
      endDate: daysFromNow(60),
      status: INTERNSHIP_STATUSES.PUBLISHED,
      createdBy: admin._id,
      assignedMentor: mentor._id,
    });

    const [openTask, expiredTask] = await InternshipTask.create([
      {
        internship: internship._id,
        title: 'API Integration Task',
        description: 'Build and document REST endpoints.',
        assignedInterns: [intern1._id],
        assignedBy: admin._id,
        assignedMentor: mentor._id,
        dueDate: daysFromNow(5),
        priority: 'HIGH',
        status: TASK_STATUSES.PUBLISHED,
      },
      {
        internship: internship._id,
        title: 'Expired Task',
        description: 'Already past deadline.',
        assignedInterns: [intern1._id],
        assignedBy: admin._id,
        assignedMentor: mentor._id,
        dueDate: daysFromNow(-1),
        priority: 'LOW',
        status: TASK_STATUSES.PUBLISHED,
      },
    ]);

    const loginToken = async (email) => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'Password123' });
      return res.body.data.accessToken;
    };

    const intern1Token = await loginToken('sub.intern1@example.com');
    const intern2Token = await loginToken('sub.intern2@example.com');
    const mentorToken = await loginToken('sub.mentor@example.com');

    // Unassigned intern2 rejected
    const unauthSubmit = await request(app)
      .post(`/api/tasks/${openTask._id}/submit`)
      .set('Authorization', `Bearer ${intern2Token}`)
      .field('submissionText', 'Unauthorized attempt');
    expect(unauthSubmit.status).toBe(403);

    // Expired deadline rejected
    const expiredSubmit = await request(app)
      .post(`/api/tasks/${expiredTask._id}/submit`)
      .set('Authorization', `Bearer ${intern1Token}`)
      .field('submissionText', 'Late work');
    expect(expiredSubmit.status).toBe(400);

    // Invalid file magic bytes rejected
    const invalidFileRes = await request(app)
      .post(`/api/tasks/${openTask._id}/submit`)
      .set('Authorization', `Bearer ${intern1Token}`)
      .field('submissionText', 'With fake pdf')
      .attach('submissionFiles', Buffer.from('plain text'), {
        filename: 'bad.pdf',
        contentType: 'application/pdf',
      });
    expect(invalidFileRes.status).toBe(422);

    // Valid submission v1
    const submitRes = await request(app)
      .post(`/api/tasks/${openTask._id}/submit`)
      .set('Authorization', `Bearer ${intern1Token}`)
      .field('submissionText', 'Initial implementation complete.')
      .field('submissionUrl', 'https://github.com/example/repo')
      .attach('submissionFiles', VALID_PDF, {
        filename: 'report.pdf',
        contentType: 'application/pdf',
      });

    expect(submitRes.status).toBe(201);
    const subId = submitRes.body.data.submission._id;
    const fileId = submitRes.body.data.submission.submissionFiles[0].fileId;
    expect(submitRes.body.data.submission.version).toBe(1);

    // File download permissions: intern1 & mentor allowed, intern2 forbidden
    expect(
      (
        await request(app)
          .get(`/api/submissions/${subId}/files/${fileId}`)
          .set('Authorization', `Bearer ${intern1Token}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/submissions/${subId}/files/${fileId}`)
          .set('Authorization', `Bearer ${mentorToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/submissions/${subId}/files/${fileId}`)
          .set('Authorization', `Bearer ${intern2Token}`)
      ).status
    ).toBe(403);

    // Mentor requests resubmission
    const reqResubmit = await request(app)
      .patch(`/api/submissions/${subId}/review`)
      .set('Authorization', `Bearer ${mentorToken}`)
      .send({
        status: SUBMISSION_STATUSES.RESUBMISSION_REQUIRED,
        reviewRemarks: 'Please add unit tests.',
      });
    expect(reqResubmit.status).toBe(200);

    // Intern resubmits -> updates same record to version 2 (no duplicate document)
    const resubmitRes = await request(app)
      .patch(`/api/submissions/${subId}`)
      .set('Authorization', `Bearer ${intern1Token}`)
      .field('submissionText', 'Added unit tests.')
      .field('submissionUrl', 'https://github.com/example/repo');
    expect(resubmitRes.status).toBe(200);
    expect(resubmitRes.body.data.submission.version).toBe(2);
    expect(resubmitRes.body.data.submission.versionHistory.length).toBe(1);
    expect(await TaskSubmission.countDocuments({ task: openTask._id, intern: intern1._id })).toBe(1);

    // Mentor approves submission
    const approveRes = await request(app)
      .patch(`/api/submissions/${subId}/review`)
      .set('Authorization', `Bearer ${mentorToken}`)
      .send({
        status: SUBMISSION_STATUSES.APPROVED,
        reviewRemarks: 'Great work!',
      });
    expect(approveRes.status).toBe(200);

    // Modification after approval is blocked
    const modifyAfterApprove = await request(app)
      .post(`/api/tasks/${openTask._id}/submit`)
      .set('Authorization', `Bearer ${intern1Token}`)
      .field('submissionText', 'Trying to edit after approval');
    expect(modifyAfterApprove.status).toBe(400);

    const saved = await TaskSubmission.findById(subId).lean();
    removePrivateFiles(saved.submissionFiles);
  });
});
