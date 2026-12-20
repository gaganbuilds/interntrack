const InternshipTask = require('../models/InternshipTask');
const { TASK_STATUSES, NOTIFICATION_TYPES } = require('../config/constants');
const notificationService = require('./notificationService');
const logger = require('../utils/logger');

let schedulerTimer = null;

/**
 * Finds published tasks whose dueDate falls within the upcoming reminder window
 * and sends a deduplicated TASK_DEADLINE notification to each assigned intern.
 * Safe to execute repeatedly (idempotent per task + reminder window).
 */
async function runDeadlineReminders({ windowHours = 24 } = {}) {
  const now = new Date();
  const cutoff = new Date(now.getTime() + windowHours * 60 * 60 * 1000);
  const windowKey = `${windowHours}h`;

  const upcomingTasks = await InternshipTask.find({
    status: TASK_STATUSES.PUBLISHED,
    dueDate: { $gt: now, $lte: cutoff },
    reminderSentWindows: { $ne: windowKey },
  })
    .select('title dueDate assignedInterns reminderSentWindows')
    .lean();

  let notificationsCreated = 0;

  for (const task of upcomingTasks) {
    // Atomic claim prevents duplicate reminders across multiple server instances
    const claimedTask = await InternshipTask.findOneAndUpdate(
      { _id: task._id, reminderSentWindows: { $ne: windowKey } },
      { $addToSet: { reminderSentWindows: windowKey } },
      { new: true }
    )
      .select('title dueDate assignedInterns')
      .lean();

    if (!claimedTask) {
      continue;
    }

    const internIds = Array.isArray(claimedTask.assignedInterns) ? claimedTask.assignedInterns : [];

    for (const internId of internIds) {
      const reminderKey = `task:${claimedTask._id}:intern:${internId}:win:${windowKey}`;
      const created = await notificationService.createNotification({
        recipient: internId,
        title: `Upcoming Deadline: ${claimedTask.title}`,
        message: `Task "${claimedTask.title}" is due on ${new Date(claimedTask.dueDate).toLocaleString()}.`,
        type: NOTIFICATION_TYPES.TASK_DEADLINE,
        relatedEntityType: 'InternshipTask',
        relatedEntityId: claimedTask._id,
        actionUrl: `/intern/tasks/${claimedTask._id}`,
        reminderKey,
      });
      if (created) {
        notificationsCreated += 1;
      }
    }
  }

  return {
    tasksChecked: upcomingTasks.length,
    notificationsCreated,
  };
}

function startReminderScheduler({ intervalMs = 60 * 60 * 1000, windowHours = 24 } = {}) {
  if (process.env.NODE_ENV === 'test' || schedulerTimer) {
    return schedulerTimer;
  }

  schedulerTimer = setInterval(() => {
    runDeadlineReminders({ windowHours }).catch((err) => {
      logger.error('Deadline reminder job failed', { message: err.message });
    });
  }, intervalMs);

  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }

  logger.info('Task deadline reminder scheduler started', { intervalMs, windowHours });
  return schedulerTimer;
}

function stopReminderScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

module.exports = {
  runDeadlineReminders,
  startReminderScheduler,
  stopReminderScheduler,
};
