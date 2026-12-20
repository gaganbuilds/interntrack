const request = require('supertest');
const createApp = require('../app');
const User = require('../models/User');
const Internship = require('../models/Internship');
const InternshipTask = require('../models/InternshipTask');
const TaskSubmission = require('../models/TaskSubmission');
const TaskEvaluation = require('../models/TaskEvaluation');
const {
  ROLES,
  INTERNSHIP_STATUSES,
  TASK_STATUSES,
  SUBMISSION_STATUSES,
  EVALUATION_RESULTS,
} = require('../config/constants');

function daysFromNow(days) {
  return new Date(Date.now() + days * 86400000);
}

describe('Task Evaluation, Score Validation & History', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('allows authorized mentor evaluation, rejects invalid scores and unauthorized evaluators, and records revision history', async () => {
    const [admin, mentor, intern] = await User.create([
      {
        name: 'Eval Admin',
        email: 'eval.admin@example.com',
        phone: '+15553010001',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'Eval Mentor',
        email: 'eval.mentor@example.com',
        phone: '+15553010002',
        password: 'Password123',
        role: ROLES.MENTOR,
      },
      {
        name: 'Eval Intern',
        email: 'eval.intern@example.com',
        phone: '+15553010003',
        password: 'Password123',
        role: ROLES.INTERN,
      },
    ]);

    const internship = await Internship.create({
      title: 'Evaluation Internship',
      slug: 'eval-internship',
      shortDescription: 'Evaluation.',
      description: 'Internship for testing task evaluations.',
      domain: 'Engineering',
      category: 'QA',
      eligibility: 'CS',
      duration: '8 weeks',
      workMode: 'REMOTE',
      location: 'Remote',
      stipendType: 'UNPAID',
      stipend: 0,
      totalSeats: 2,
      applicationDeadline: daysFromNow(5),
      startDate: daysFromNow(1),
      endDate: daysFromNow(60),
      status: INTERNSHIP_STATUSES.PUBLISHED,
      createdBy: admin._id,
      assignedMentor: mentor._id,
    });

    const task = await InternshipTask.create({
      internship: internship._id,
      title: 'Write Test Suite',
      description: 'Write integration tests.',
      assignedInterns: [intern._id],
      assignedBy: admin._id,
      assignedMentor: mentor._id,
      dueDate: daysFromNow(5),
      status: TASK_STATUSES.PUBLISHED,
    });

    const submission = await TaskSubmission.create({
      task: task._id,
      intern: intern._id,
      submissionText: 'Completed test suite.',
      status: SUBMISSION_STATUSES.APPROVED,
    });

    const loginToken = async (email) => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'Password123' });
      return res.body.data.accessToken;
    };

    const mentorToken = await loginToken('eval.mentor@example.com');
    const internToken = await loginToken('eval.intern@example.com');

    // Intern cannot evaluate
    const unauthEval = await request(app)
      .post(`/api/submissions/${submission._id}/evaluate`)
      .set('Authorization', `Bearer ${internToken}`)
      .send({ score: 90, maxScore: 100, result: EVALUATION_RESULTS.PASS });
    expect(unauthEval.status).toBe(403);

    // Invalid score > maxScore rejected
    const badScore = await request(app)
      .post(`/api/submissions/${submission._id}/evaluate`)
      .set('Authorization', `Bearer ${mentorToken}`)
      .send({ score: 120, maxScore: 100, result: EVALUATION_RESULTS.PASS });
    expect(badScore.status).toBe(400);

    // Valid initial evaluation
    const eval1 = await request(app)
      .post(`/api/submissions/${submission._id}/evaluate`)
      .set('Authorization', `Bearer ${mentorToken}`)
      .send({
        score: 82,
        maxScore: 100,
        result: EVALUATION_RESULTS.PASS,
        strengths: 'Clean test coverage',
        improvements: 'Add edge case assertions',
        overallFeedback: 'Solid work.',
      });
    expect(eval1.status).toBe(201);

    // Revise evaluation -> records history
    const eval2 = await request(app)
      .post(`/api/submissions/${submission._id}/evaluate`)
      .set('Authorization', `Bearer ${mentorToken}`)
      .send({
        score: 92,
        maxScore: 100,
        result: EVALUATION_RESULTS.PASS,
        overallFeedback: 'Updated after reviewing edge cases.',
      });
    expect(eval2.status).toBe(201);
    expect(eval2.body.data.evaluation.score).toBe(92);
    expect(eval2.body.data.evaluation.evaluationHistory.length).toBe(1);
    expect(eval2.body.data.evaluation.evaluationHistory[0].score).toBe(82);
    expect(await TaskEvaluation.countDocuments({ submission: submission._id })).toBe(1);

    // Intern views evaluation feedback
    const myEvals = await request(app)
      .get('/api/evaluations/my')
      .set('Authorization', `Bearer ${internToken}`);
    expect(myEvals.status).toBe(200);
    expect(myEvals.body.data.evaluations.length).toBe(1);
    expect(myEvals.body.data.evaluations[0].score).toBe(92);
  });
});
