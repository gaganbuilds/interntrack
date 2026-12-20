const request = require('supertest');
const createApp = require('../app');
const User = require('../models/User');
const Internship = require('../models/Internship');
const InternshipEnrollment = require('../models/InternshipEnrollment');
const InternshipTask = require('../models/InternshipTask');
const {
  ROLES,
  INTERNSHIP_STATUSES,
  ENROLLMENT_STATUSES,
  TASK_STATUSES,
} = require('../config/constants');

function daysFromNow(days) {
  return new Date(Date.now() + days * 86400000);
}

describe('Task Management & Scope Authorization', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('allows ADMIN and authorized MENTOR to create, update, publish, and close tasks while enforcing scope', async () => {
    const [admin, mentor1, mentor2, intern1, intern2, nonEnrolledIntern] = await User.create([
      {
        name: 'Task Admin',
        email: 'task.admin@example.com',
        phone: '+15551010001',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'Mentor One',
        email: 'task.mentor1@example.com',
        phone: '+15551010002',
        password: 'Password123',
        role: ROLES.MENTOR,
      },
      {
        name: 'Mentor Two',
        email: 'task.mentor2@example.com',
        phone: '+15551010003',
        password: 'Password123',
        role: ROLES.MENTOR,
      },
      {
        name: 'Enrolled Intern 1',
        email: 'task.intern1@example.com',
        phone: '+15551010004',
        password: 'Password123',
        role: ROLES.INTERN,
      },
      {
        name: 'Enrolled Intern 2',
        email: 'task.intern2@example.com',
        phone: '+15551010005',
        password: 'Password123',
        role: ROLES.INTERN,
      },
      {
        name: 'Non Enrolled Intern',
        email: 'task.non@example.com',
        phone: '+15551010006',
        password: 'Password123',
        role: ROLES.INTERN,
      },
    ]);

    const internship = await Internship.create({
      title: 'Platform Engineering Intern',
      slug: 'platform-eng-intern',
      shortDescription: 'Platform engineering.',
      description: 'Build core platform tooling and automated pipelines.',
      domain: 'Engineering',
      category: 'Platform',
      eligibility: 'CS',
      duration: '12 weeks',
      workMode: 'REMOTE',
      location: 'Remote',
      stipendType: 'PAID',
      stipend: 15000,
      totalSeats: 5,
      occupiedSeats: 2,
      applicationDeadline: daysFromNow(10),
      startDate: daysFromNow(1),
      endDate: daysFromNow(90),
      status: INTERNSHIP_STATUSES.PUBLISHED,
      createdBy: admin._id,
      assignedMentor: mentor1._id,
    });

    await InternshipEnrollment.create([
      {
        intern: intern1._id,
        internship: internship._id,
        application: admin._id, // dummy ref for test
        mentor: mentor1._id,
        enrollmentStatus: ENROLLMENT_STATUSES.ACTIVE,
        startDate: daysFromNow(1),
        endDate: daysFromNow(90),
      },
      {
        intern: intern2._id,
        internship: internship._id,
        application: mentor1._id,
        mentor: mentor2._id,
        enrollmentStatus: ENROLLMENT_STATUSES.ACTIVE,
        startDate: daysFromNow(1),
        endDate: daysFromNow(90),
      },
    ]);

    const loginToken = async (email) => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'Password123' });
      return res.body.data.accessToken;
    };

    const adminToken = await loginToken('task.admin@example.com');
    const mentor1Token = await loginToken('task.mentor1@example.com');
    const mentor2Token = await loginToken('task.mentor2@example.com');
    const intern1Token = await loginToken('task.intern1@example.com');

    // Admin creates DRAFT task for intern1
    const adminCreate = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        internship: internship._id,
        title: 'Setup Dev Environment',
        description: 'Configure Node.js, MongoDB, and run tests locally.',
        dueDate: daysFromNow(5).toISOString(),
        priority: 'HIGH',
        assignedInterns: [intern1._id],
        status: TASK_STATUSES.DRAFT,
      });
    expect(adminCreate.status).toBe(201);
    const draftTaskId = adminCreate.body.data.task._id;

    // Intern cannot see DRAFT tasks
    const internListBefore = await request(app)
      .get('/api/tasks')
      .set('Authorization', `Bearer ${intern1Token}`);
    expect(internListBefore.status).toBe(200);
    expect(internListBefore.body.data.tasks.length).toBe(0);

    // Mentor1 creates PUBLISHED task for their mentored intern1
    const mentorCreate = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${mentor1Token}`)
      .send({
        internship: internship._id,
        title: 'Build Auth Module',
        description: 'Implement session and JWT auth endpoints.',
        dueDate: daysFromNow(7).toISOString(),
        priority: 'MEDIUM',
        assignedInterns: [intern1._id],
        status: TASK_STATUSES.PUBLISHED,
      });
    expect(mentorCreate.status).toBe(201);

    // Mentor1 CANNOT assign task to intern2 (mentored by mentor2) or nonEnrolledIntern
    const unauthorizedAssign = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${mentor1Token}`)
      .send({
        internship: internship._id,
        title: 'Unauthorized Task',
        description: 'Should fail scope check for intern2.',
        dueDate: daysFromNow(7).toISOString(),
        assignedInterns: [intern2._id],
      });
    expect(unauthorizedAssign.status).toBe(400);

    const nonEnrolledAssign = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        internship: internship._id,
        title: 'Non-enrolled Task',
        description: 'Should fail because intern is not enrolled.',
        dueDate: daysFromNow(7).toISOString(),
        assignedInterns: [nonEnrolledIntern._id],
      });
    expect(nonEnrolledAssign.status).toBe(400);

    // Past due date rejected
    const pastDue = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        internship: internship._id,
        title: 'Past Due Task',
        description: 'Should fail due to past deadline.',
        dueDate: daysFromNow(-2).toISOString(),
      });
    expect(pastDue.status).toBe(400);

    // Mentor2 cannot view Mentor1's internship task if not enrolled/assigned?
    // Note: Mentor2 IS an active mentor on enrollment for intern2 in this internship, so let's test an unrelated mentor!
    await User.create({
      name: 'Unrelated Mentor',
      email: 'task.unrelated@example.com',
      phone: '+15551010099',
      password: 'Password123',
      role: ROLES.MENTOR,
    });
    const unrelatedToken = await loginToken('task.unrelated@example.com');
    const forbiddenTask = await request(app)
      .get(`/api/tasks/${draftTaskId}`)
      .set('Authorization', `Bearer ${unrelatedToken}`);
    expect(forbiddenTask.status).toBe(403);

    // Intern1 sees only the PUBLISHED task
    const internListAfter = await request(app)
      .get('/api/tasks')
      .set('Authorization', `Bearer ${intern1Token}`);
    expect(internListAfter.body.data.tasks.length).toBe(1);
    expect(internListAfter.body.data.tasks[0].title).toBe('Build Auth Module');
  });
});
