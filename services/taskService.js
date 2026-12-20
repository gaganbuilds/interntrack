const mongoose = require('mongoose');
const fs = require('fs');
const InternshipTask = require('../models/InternshipTask');
const Internship = require('../models/Internship');
const InternshipEnrollment = require('../models/InternshipEnrollment');
const TaskSubmission = require('../models/TaskSubmission');
const {
  ROLES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_STATUS_LIST,
  ENROLLMENT_STATUSES,
  NOTIFICATION_TYPES,
} = require('../config/constants');
const AppError = require('../utils/AppError');
const notificationService = require('./notificationService');
const { removePrivateFiles } = require('../middleware/submissionUploadMiddleware');

function assertValidObjectId(id, message = 'Invalid identifier.') {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(message, 400, { code: 'INVALID_ID' });
  }
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function getMentorAuthorizedInternshipIds(mentorId) {
  const [directInternships, enrollmentInternships] = await Promise.all([
    Internship.find({ assignedMentor: mentorId }).select('_id').lean(),
    InternshipEnrollment.distinct('internship', {
      mentor: mentorId,
      enrollmentStatus: ENROLLMENT_STATUSES.ACTIVE,
    }),
  ]);

  const set = new Set([
    ...directInternships.map((i) => String(i._id)),
    ...enrollmentInternships.map((id) => String(id)),
  ]);
  return Array.from(set);
}

async function assertAuthorizedForInternship(user, internshipId) {
  assertValidObjectId(internshipId, 'Invalid internship identifier.');
  const internship = await Internship.findById(internshipId).lean();
  if (!internship) {
    throw new AppError('Internship not found.', 404, { code: 'NOT_FOUND' });
  }

  if (user.role === ROLES.ADMIN) {
    return internship;
  }

  if (user.role === ROLES.MENTOR) {
    const isDirect =
      internship.assignedMentor && String(internship.assignedMentor) === String(user._id);
    if (isDirect) {
      return internship;
    }

    const hasEnrollment = await InternshipEnrollment.findOne({
      internship: internship._id,
      mentor: user._id,
      enrollmentStatus: ENROLLMENT_STATUSES.ACTIVE,
    })
      .select('_id')
      .lean();

    if (hasEnrollment) {
      return internship;
    }
  }

  throw new AppError('You are not authorized to manage tasks for this internship.', 403, {
    code: 'FORBIDDEN',
  });
}

async function validateEnrolledInterns(internshipId, rawInternIds = [], actor) {
  const uniqueIds = Array.from(
    new Set(
      (Array.isArray(rawInternIds) ? rawInternIds : [rawInternIds])
        .map((id) => String(id || '').trim())
        .filter(Boolean)
    )
  );

  if (uniqueIds.length === 0) {
    return [];
  }

  for (const id of uniqueIds) {
    assertValidObjectId(id, 'Invalid intern identifier in assignment list.');
  }

  const enrollmentQuery = {
    internship: internshipId,
    intern: { $in: uniqueIds },
    enrollmentStatus: ENROLLMENT_STATUSES.ACTIVE,
  };

  if (actor.role === ROLES.MENTOR) {
    enrollmentQuery.mentor = actor._id;
  }

  const validEnrollments = await InternshipEnrollment.find(enrollmentQuery)
    .populate('intern', 'isActive')
    .lean();

  const activeValidInternIds = new Set(
    validEnrollments
      .filter((e) => e.intern && e.intern.isActive)
      .map((e) => String(e.intern._id))
  );

  const invalidOrUnauthorized = uniqueIds.filter((id) => !activeValidInternIds.has(id));
  if (invalidOrUnauthorized.length > 0) {
    throw new AppError(
      'Tasks can only be assigned to active interns enrolled in this internship within your authorized scope.',
      400,
      { code: 'INVALID_INTERN_ASSIGNMENT' }
    );
  }

  return uniqueIds;
}

async function notifyAssignedInterns(task, internIds) {
  if (!Array.isArray(internIds) || internIds.length === 0) {
    return;
  }
  const items = internIds.map((internId) => ({
    recipient: internId,
    title: `New Task Assigned: ${task.title}`,
    message: `You have been assigned "${task.title}" due on ${new Date(task.dueDate).toLocaleDateString()}.`,
    type: NOTIFICATION_TYPES.TASK_ASSIGNED,
    relatedEntityType: 'InternshipTask',
    relatedEntityId: task._id,
    actionUrl: `/intern/tasks/${task._id}`,
  }));
  await notificationService.createBulkNotifications(items);
}

async function createTask(data, actor, attachments = []) {
  try {
    const internship = await assertAuthorizedForInternship(actor, data.internship);

    const dueDate = new Date(data.dueDate);
    if (Number.isNaN(dueDate.getTime()) || dueDate <= new Date()) {
      throw new AppError('Task due date must be a valid future date.', 400, {
        code: 'INVALID_DUE_DATE',
      });
    }

    const assignedInterns = await validateEnrolledInterns(
      internship._id,
      data.assignedInterns || [],
      actor
    );

    const priority = TASK_PRIORITIES.includes(data.priority) ? data.priority : 'MEDIUM';
    const initialStatus =
      data.status === TASK_STATUSES.PUBLISHED ? TASK_STATUSES.PUBLISHED : TASK_STATUSES.DRAFT;

    const assignedMentor =
      actor.role === ROLES.MENTOR
        ? actor._id
        : data.assignedMentor || internship.assignedMentor || null;

    const task = await InternshipTask.create({
      internship: internship._id,
      title: String(data.title || '').trim(),
      description: String(data.description || '').trim(),
      instructions: String(data.instructions || '').trim(),
      assignedInterns,
      assignedBy: actor._id,
      assignedMentor,
      dueDate,
      priority,
      attachments,
      status: initialStatus,
    });

    if (initialStatus === TASK_STATUSES.PUBLISHED && assignedInterns.length > 0) {
      await notifyAssignedInterns(task, assignedInterns);
    }

    return task.toObject();
  } catch (err) {
    removePrivateFiles(attachments);
    throw err;
  }
}

async function updateTask(taskId, data, actor, newAttachments = []) {
  try {
    assertValidObjectId(taskId, 'Invalid task identifier.');
    const task = await InternshipTask.findById(taskId);
    if (!task) {
      throw new AppError('Task not found.', 404, { code: 'NOT_FOUND' });
    }

    await assertAuthorizedForInternship(actor, task.internship);

    if (data.dueDate) {
      const dueDate = new Date(data.dueDate);
      if (Number.isNaN(dueDate.getTime())) {
        throw new AppError('Invalid due date.', 400, { code: 'INVALID_DUE_DATE' });
      }
      task.dueDate = dueDate;
    }

    const prevInterns = new Set(task.assignedInterns.map((id) => String(id)));
    if (data.assignedInterns !== undefined) {
      task.assignedInterns = await validateEnrolledInterns(
        task.internship,
        data.assignedInterns,
        actor
      );
    }

    if (data.title !== undefined) task.title = String(data.title).trim();
    if (data.description !== undefined) task.description = String(data.description).trim();
    if (data.instructions !== undefined) task.instructions = String(data.instructions).trim();
    if (data.priority && TASK_PRIORITIES.includes(data.priority)) {
      task.priority = data.priority;
    }
    if (newAttachments.length > 0) {
      task.attachments = [...task.attachments, ...newAttachments];
    }

    await task.save();

    if (task.status === TASK_STATUSES.PUBLISHED) {
      const newlyAdded = task.assignedInterns
        .map((id) => String(id))
        .filter((id) => !prevInterns.has(id));
      await notifyAssignedInterns(task, newlyAdded);
    }

    return task.toObject();
  } catch (err) {
    removePrivateFiles(newAttachments);
    throw err;
  }
}

async function assignInternsToTask(taskId, internIds, actor) {
  assertValidObjectId(taskId, 'Invalid task identifier.');
  const task = await InternshipTask.findById(taskId);
  if (!task) {
    throw new AppError('Task not found.', 404, { code: 'NOT_FOUND' });
  }

  await assertAuthorizedForInternship(actor, task.internship);
  const validatedIds = await validateEnrolledInterns(task.internship, internIds, actor);

  const existingSet = new Set(task.assignedInterns.map((id) => String(id)));
  const merged = Array.from(new Set([...existingSet, ...validatedIds]));
  const newlyAdded = validatedIds.filter((id) => !existingSet.has(id));

  task.assignedInterns = merged;
  await task.save();

  if (task.status === TASK_STATUSES.PUBLISHED && newlyAdded.length > 0) {
    await notifyAssignedInterns(task, newlyAdded);
  }

  return task.toObject();
}

async function publishTask(taskId, actor) {
  assertValidObjectId(taskId, 'Invalid task identifier.');
  const task = await InternshipTask.findById(taskId);
  if (!task) {
    throw new AppError('Task not found.', 404, { code: 'NOT_FOUND' });
  }

  await assertAuthorizedForInternship(actor, task.internship);

  if (task.status === TASK_STATUSES.CLOSED) {
    throw new AppError('Closed tasks cannot be republished.', 400, {
      code: 'INVALID_STATUS_TRANSITION',
    });
  }

  const wasDraft = task.status === TASK_STATUSES.DRAFT;
  task.status = TASK_STATUSES.PUBLISHED;
  await task.save();

  if (wasDraft && task.assignedInterns.length > 0) {
    await notifyAssignedInterns(task, task.assignedInterns);
  }

  return task.toObject();
}

async function closeTask(taskId, actor) {
  assertValidObjectId(taskId, 'Invalid task identifier.');
  const task = await InternshipTask.findById(taskId);
  if (!task) {
    throw new AppError('Task not found.', 404, { code: 'NOT_FOUND' });
  }

  await assertAuthorizedForInternship(actor, task.internship);
  task.status = TASK_STATUSES.CLOSED;
  await task.save();
  return task.toObject();
}

async function deleteTask(taskId, actor) {
  assertValidObjectId(taskId, 'Invalid task identifier.');
  const task = await InternshipTask.findById(taskId);
  if (!task) {
    throw new AppError('Task not found.', 404, { code: 'NOT_FOUND' });
  }

  await assertAuthorizedForInternship(actor, task.internship);

  const submissionCount = await TaskSubmission.countDocuments({ task: task._id });
  if (submissionCount > 0) {
    throw new AppError(
      'Cannot delete a task that already has submissions. Close it instead.',
      400,
      { code: 'TASK_HAS_SUBMISSIONS' }
    );
  }

  removePrivateFiles(task.attachments);
  await InternshipTask.deleteOne({ _id: task._id });
  return true;
}

async function listTasksForUser(
  user,
  { internshipId = '', status = '', priority = '', search = '', page = 1, limit = 10 } = {}
) {
  const query = {};

  if (user.role === ROLES.INTERN) {
    query.assignedInterns = user._id;
    query.status = { $ne: TASK_STATUSES.DRAFT };
  } else if (user.role === ROLES.MENTOR) {
    const authorizedInternshipIds = await getMentorAuthorizedInternshipIds(user._id);
    query.$or = [
      { assignedMentor: user._id },
      { assignedBy: user._id },
      { internship: { $in: authorizedInternshipIds } },
    ];
  }

  if (internshipId && mongoose.Types.ObjectId.isValid(internshipId)) {
    query.internship = internshipId;
  }

  if (status && TASK_STATUS_LIST.includes(status)) {
    if (user.role === ROLES.INTERN && status === TASK_STATUSES.DRAFT) {
      query.status = '__NONE__';
    } else {
      query.status = status;
    }
  }

  if (priority && TASK_PRIORITIES.includes(priority)) {
    query.priority = priority;
  }

  const trimmedSearch = String(search || '').trim();
  if (trimmedSearch) {
    query.title = new RegExp(escapeRegex(trimmedSearch), 'i');
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const requestedPage = Math.max(Number(page) || 1, 1);

  const total = await InternshipTask.countDocuments(query);
  const totalPages = Math.max(Math.ceil(total / safeLimit), 1);
  const currentPage = Math.min(requestedPage, totalPages);
  const skip = (currentPage - 1) * safeLimit;

  const tasks = await InternshipTask.find(query)
    .populate('internship', 'title slug status')
    .populate('assignedMentor', 'name email')
    .sort({ dueDate: 1, createdAt: -1 })
    .skip(skip)
    .limit(safeLimit)
    .lean();

  // Attach submission status for INTERN or submission counts for ADMIN/MENTOR
  let enrichedTasks = tasks;
  if (tasks.length > 0) {
    const taskIds = tasks.map((t) => t._id);
    if (user.role === ROLES.INTERN) {
      const subs = await TaskSubmission.find({
        task: { $in: taskIds },
        intern: user._id,
      })
        .select('task status version')
        .lean();
      const subMap = new Map(subs.map((s) => [String(s.task), s]));
      enrichedTasks = tasks.map((t) => ({
        ...t,
        mySubmission: subMap.get(String(t._id)) || null,
      }));
    } else {
      const counts = await TaskSubmission.aggregate([
        { $match: { task: { $in: taskIds } } },
        { $group: { _id: '$task', count: { $sum: 1 } } },
      ]);
      const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
      enrichedTasks = tasks.map((t) => ({
        ...t,
        submissionCount: countMap.get(String(t._id)) || 0,
      }));
    }
  }

  return {
    tasks: enrichedTasks,
    pagination: {
      total,
      page: currentPage,
      limit: safeLimit,
      totalPages,
      hasPrev: currentPage > 1,
      hasNext: currentPage < totalPages,
    },
    filters: {
      internshipId: internshipId || '',
      status: status || '',
      priority: priority || '',
      search: trimmedSearch,
    },
  };
}

async function getTaskDetailForUser(taskId, user) {
  assertValidObjectId(taskId, 'Invalid task identifier.');

  const task = await InternshipTask.findById(taskId)
    .populate('internship', 'title slug status assignedMentor')
    .populate('assignedInterns', 'name email profileImage')
    .populate('assignedBy', 'name email')
    .populate('assignedMentor', 'name email')
    .lean();

  if (!task) {
    throw new AppError('Task not found.', 404, { code: 'NOT_FOUND' });
  }

  if (user.role === ROLES.INTERN) {
    const isAssigned = (task.assignedInterns || []).some(
      (i) => String(i._id) === String(user._id)
    );
    if (!isAssigned || task.status === TASK_STATUSES.DRAFT) {
      throw new AppError('You do not have permission to view this task.', 403, {
        code: 'FORBIDDEN',
      });
    }

    const mySubmission = await TaskSubmission.findOne({
      task: task._id,
      intern: user._id,
    }).lean();

    return { task, mySubmission, submissions: [] };
  }

  if (user.role === ROLES.MENTOR) {
    await assertAuthorizedForInternship(user, task.internship._id);
  }

  const submissions = await TaskSubmission.find({ task: task._id })
    .populate('intern', 'name email')
    .sort({ submittedAt: -1 })
    .lean();

  return { task, mySubmission: null, submissions };
}

async function getAuthorizedTaskAttachment(taskId, fileId, user) {
  const { task } = await getTaskDetailForUser(taskId, user);
  const file = (task.attachments || []).find((f) => f.fileId === fileId);
  if (!file || !file.path || !fs.existsSync(file.path)) {
    throw new AppError('Task attachment not found.', 404, { code: 'FILE_NOT_FOUND' });
  }
  return file;
}

module.exports = {
  getMentorAuthorizedInternshipIds,
  assertAuthorizedForInternship,
  createTask,
  updateTask,
  assignInternsToTask,
  publishTask,
  closeTask,
  deleteTask,
  listTasksForUser,
  getTaskDetailForUser,
  getAuthorizedTaskAttachment,
};
