const request = require('supertest');
const createApp = require('../app');
const User = require('../models/User');
const Internship = require('../models/Internship');
const InternshipTask = require('../models/InternshipTask');
const Notification = require('../models/Notification');
const notificationService = require('../services/notificationService');
const reminderService = require('../services/reminderService');
const {
  ROLES,
  INTERNSHIP_STATUSES,
  TASK_STATUSES,
  NOTIFICATION_TYPES,
} = require('../config/constants');

function daysFromNow(days) {
  return new Date(Date.now() + days * 86400000);
}

describe('In-App Notifications & Deadline Reminder Scheduler', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  it('isolates notifications by recipient, tracks unread count, and marks read / read-all', async () => {
    const [intern1, intern2] = await User.create([
      {
        name: 'Notif Intern 1',
        email: 'notif1@example.com',
        phone: '+15554010001',
        password: 'Password123',
        role: ROLES.INTERN,
      },
      {
        name: 'Notif Intern 2',
        email: 'notif2@example.com',
        phone: '+15554010002',
        password: 'Password123',
        role: ROLES.INTERN,
      },
    ]);

    const n1 = await notificationService.createNotification({
      recipient: intern1._id,
      title: 'Task Assigned',
      message: 'Complete Sprint 4 module.',
      type: NOTIFICATION_TYPES.TASK_ASSIGNED,
    });
    await notificationService.createNotification({
      recipient: intern1._id,
      title: 'Evaluation Ready',
      message: 'Score posted.',
      type: NOTIFICATION_TYPES.EVALUATION_COMPLETED,
    });

    const loginToken = async (email) => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'Password123' });
      return res.body.data.accessToken;
    };

    const token1 = await loginToken('notif1@example.com');
    const token2 = await loginToken('notif2@example.com');

    // Intern 1 sees 2 unread
    const list1 = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${token1}`);
    expect(list1.status).toBe(200);
    expect(list1.body.data.unreadCount).toBe(2);

    // Intern 2 cannot mark Intern 1's notification as read
    const hijack = await request(app)
      .patch(`/api/notifications/${n1._id}/read`)
      .set('Authorization', `Bearer ${token2}`);
    expect(hijack.status).toBe(403);

    // Mark single as read
    const markOne = await request(app)
      .patch(`/api/notifications/${n1._id}/read`)
      .set('Authorization', `Bearer ${token1}`);
    expect(markOne.status).toBe(200);
    expect(markOne.body.data.notification.isRead).toBe(true);
    expect(await notificationService.getUnreadCount(intern1._id)).toBe(1);

    // Mark all as read
    const markAll = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', `Bearer ${token1}`);
    expect(markAll.status).toBe(200);
    expect(await notificationService.getUnreadCount(intern1._id)).toBe(0);
  });

  it('sends deadline reminders idempotently without duplicates on repeated runs', async () => {
    const [admin, intern] = await User.create([
      {
        name: 'Rem Admin',
        email: 'rem.admin@example.com',
        phone: '+15554020001',
        password: 'Password123',
        role: ROLES.ADMIN,
      },
      {
        name: 'Rem Intern',
        email: 'rem.intern@example.com',
        phone: '+15554020002',
        password: 'Password123',
        role: ROLES.INTERN,
      },
    ]);

    const internship = await Internship.create({
      title: 'Reminder Internship',
      slug: 'reminder-internship',
      shortDescription: 'Reminders.',
      description: 'Internship for deadline reminder testing.',
      domain: 'Engineering',
      category: 'Backend',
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
    });

    // Due in 12 hours -> inside 24h window
    await InternshipTask.create({
      internship: internship._id,
      title: 'Due Soon Task',
      description: 'Submit within 12 hours.',
      assignedInterns: [intern._id],
      assignedBy: admin._id,
      dueDate: new Date(Date.now() + 12 * 60 * 60 * 1000),
      status: TASK_STATUSES.PUBLISHED,
    });

    const firstRun = await reminderService.runDeadlineReminders({ windowHours: 24 });
    expect(firstRun.notificationsCreated).toBe(1);

    const secondRun = await reminderService.runDeadlineReminders({ windowHours: 24 });
    expect(secondRun.notificationsCreated).toBe(0);
    expect(await Notification.countDocuments({ recipient: intern._id })).toBe(1);
  });
});
