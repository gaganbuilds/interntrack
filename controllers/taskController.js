const { validationResult } = require('express-validator');
const taskService = require('../services/taskService');
const Internship = require('../models/Internship');
const InternshipEnrollment = require('../models/InternshipEnrollment');
const {
  ROLES,
  TASK_PRIORITIES,
  TASK_STATUS_LIST,
  ENROLLMENT_STATUSES,
} = require('../config/constants');
const { removePrivateFiles } = require('../middleware/submissionUploadMiddleware');
const asyncHandler = require('../utils/asyncHandler');

async function getAuthorizedInternshipsAndEnrollments(user) {
  const internshipQuery =
    user.role === ROLES.MENTOR
      ? { _id: { $in: await taskService.getMentorAuthorizedInternshipIds(user._id) } }
      : {};

  const enrollmentQuery = { enrollmentStatus: ENROLLMENT_STATUSES.ACTIVE };
  if (user.role === ROLES.MENTOR) {
    enrollmentQuery.mentor = user._id;
  }

  const [internships, enrollments] = await Promise.all([
    Internship.find(internshipQuery).select('title status').sort({ createdAt: -1 }).lean(),
    InternshipEnrollment.find(enrollmentQuery)
      .populate('intern', 'name email isActive')
      .populate('internship', 'title')
      .lean(),
  ]);

  return {
    internships,
    enrollments: enrollments.filter((e) => e.intern && e.intern.isActive),
  };
}

const listManageTasks = asyncHandler(async (req, res) => {
  const { internshipId, status, priority, search, page } = req.query;
  const [result, { internships }] = await Promise.all([
    taskService.listTasksForUser(req.user, {
      internshipId,
      status,
      priority,
      search,
      page,
      limit: 10,
    }),
    getAuthorizedInternshipsAndEnrollments(req.user),
  ]);

  res.render('tasks/manage', {
    title: 'Task Management',
    breadcrumbs: [
      { label: 'Dashboard', href: '/dashboard' },
      { label: 'Tasks', href: null },
    ],
    internships,
    statuses: TASK_STATUS_LIST,
    priorities: TASK_PRIORITIES,
    ...result,
  });
});

const showCreateTask = asyncHandler(async (req, res) => {
  const { internships, enrollments } = await getAuthorizedInternshipsAndEnrollments(req.user);

  res.render('tasks/form', {
    title: 'Create Task',
    breadcrumbs: [
      { label: 'Dashboard', href: '/dashboard' },
      { label: 'Tasks', href: '/tasks' },
      { label: 'Create', href: null },
    ],
    mode: 'create',
    actionUrl: '/tasks',
    internships,
    enrollments,
    priorities: TASK_PRIORITIES,
    formData: {},
    errors: [],
  });
});

const createTask = asyncHandler(async (req, res) => {
  const validation = validationResult(req);
  const errors = validation.isEmpty()
    ? []
    : validation.array({ onlyFirstError: true }).map((e) => e.msg);
  if (req.fileValidationError) errors.unshift(req.fileValidationError);

  const files = req.uploadedPrivateFiles || [];
  if (errors.length > 0) {
    removePrivateFiles(files);
    const { internships, enrollments } = await getAuthorizedInternshipsAndEnrollments(req.user);
    return res.status(422).render('tasks/form', {
      title: 'Create Task',
      breadcrumbs: [
        { label: 'Dashboard', href: '/dashboard' },
        { label: 'Tasks', href: '/tasks' },
        { label: 'Create', href: null },
      ],
      mode: 'create',
      actionUrl: '/tasks',
      internships,
      enrollments,
      priorities: TASK_PRIORITIES,
      formData: req.body,
      errors,
    });
  }

  try {
    const task = await taskService.createTask(req.body, req.user, files);
    req.flash('success', `Task "${task.title}" created.`);
    return res.redirect(`/tasks/${task._id}`);
  } catch (err) {
    const { internships, enrollments } = await getAuthorizedInternshipsAndEnrollments(req.user);
    return res.status(err.statusCode || 400).render('tasks/form', {
      title: 'Create Task',
      breadcrumbs: [
        { label: 'Dashboard', href: '/dashboard' },
        { label: 'Tasks', href: '/tasks' },
        { label: 'Create', href: null },
      ],
      mode: 'create',
      actionUrl: '/tasks',
      internships,
      enrollments,
      priorities: TASK_PRIORITIES,
      formData: req.body,
      errors: [err.message],
    });
  }
});

const showTaskDetail = asyncHandler(async (req, res) => {
  const { task, submissions } = await taskService.getTaskDetailForUser(req.params.id, req.user);

  res.render('tasks/show', {
    title: task.title,
    breadcrumbs: [
      { label: 'Dashboard', href: '/dashboard' },
      { label: 'Tasks', href: '/tasks' },
      { label: task.title, href: null },
    ],
    task,
    submissions,
  });
});

const showEditTask = asyncHandler(async (req, res) => {
  const [{ task }, { internships, enrollments }] = await Promise.all([
    taskService.getTaskDetailForUser(req.params.id, req.user),
    getAuthorizedInternshipsAndEnrollments(req.user),
  ]);

  res.render('tasks/form', {
    title: `Edit: ${task.title}`,
    breadcrumbs: [
      { label: 'Dashboard', href: '/dashboard' },
      { label: 'Tasks', href: '/tasks' },
      { label: task.title, href: `/tasks/${task._id}` },
      { label: 'Edit', href: null },
    ],
    mode: 'edit',
    actionUrl: `/tasks/${task._id}/update`,
    internships,
    enrollments,
    priorities: TASK_PRIORITIES,
    formData: {
      ...task,
      internship: String(task.internship._id),
      assignedInterns: (task.assignedInterns || []).map((i) => String(i._id)),
      dueDate: task.dueDate ? new Date(task.dueDate).toISOString().slice(0, 10) : '',
    },
    errors: [],
  });
});

const updateTask = asyncHandler(async (req, res) => {
  const validation = validationResult(req);
  const errors = validation.isEmpty()
    ? []
    : validation.array({ onlyFirstError: true }).map((e) => e.msg);
  if (req.fileValidationError) errors.unshift(req.fileValidationError);

  const files = req.uploadedPrivateFiles || [];
  if (errors.length > 0) {
    removePrivateFiles(files);
    const { internships, enrollments } = await getAuthorizedInternshipsAndEnrollments(req.user);
    return res.status(422).render('tasks/form', {
      title: 'Edit Task',
      breadcrumbs: [
        { label: 'Dashboard', href: '/dashboard' },
        { label: 'Tasks', href: '/tasks' },
        { label: 'Edit', href: null },
      ],
      mode: 'edit',
      actionUrl: `/tasks/${req.params.id}/update`,
      internships,
      enrollments,
      priorities: TASK_PRIORITIES,
      formData: req.body,
      errors,
    });
  }

  try {
    await taskService.updateTask(req.params.id, req.body, req.user, files);
    req.flash('success', 'Task updated successfully.');
    return res.redirect(`/tasks/${req.params.id}`);
  } catch (err) {
    req.flash('error', err.message);
    return res.redirect(`/tasks/${req.params.id}/edit`);
  }
});

const publishTask = asyncHandler(async (req, res) => {
  try {
    await taskService.publishTask(req.params.id, req.user);
    req.flash('success', 'Task published and assigned interns notified.');
  } catch (err) {
    req.flash('error', err.message);
  }
  return res.redirect(`/tasks/${req.params.id}`);
});

const closeTask = asyncHandler(async (req, res) => {
  try {
    await taskService.closeTask(req.params.id, req.user);
    req.flash('success', 'Task closed.');
  } catch (err) {
    req.flash('error', err.message);
  }
  return res.redirect(`/tasks/${req.params.id}`);
});

const deleteTask = asyncHandler(async (req, res) => {
  try {
    await taskService.deleteTask(req.params.id, req.user);
    req.flash('success', 'Task deleted.');
    return res.redirect('/tasks');
  } catch (err) {
    req.flash('error', err.message);
    return res.redirect(`/tasks/${req.params.id}`);
  }
});

// Intern Task Views
const listInternTasks = asyncHandler(async (req, res) => {
  const { status, priority, search, page } = req.query;
  const result = await taskService.listTasksForUser(req.user, {
    status,
    priority,
    search,
    page,
    limit: 10,
  });

  res.render('tasks/intern-index', {
    title: 'My Tasks',
    breadcrumbs: [
      { label: 'Dashboard', href: '/intern/dashboard' },
      { label: 'My Tasks', href: null },
    ],
    statuses: TASK_STATUS_LIST.filter((s) => s !== 'DRAFT'),
    priorities: TASK_PRIORITIES,
    ...result,
  });
});

const showInternTaskDetail = asyncHandler(async (req, res) => {
  const { task, mySubmission } = await taskService.getTaskDetailForUser(req.params.id, req.user);
  const deadlinePassed = new Date() > new Date(task.dueDate);

  res.render('tasks/intern-show', {
    title: task.title,
    breadcrumbs: [
      { label: 'Dashboard', href: '/intern/dashboard' },
      { label: 'My Tasks', href: '/intern/tasks' },
      { label: task.title, href: null },
    ],
    task,
    mySubmission,
    deadlinePassed,
  });
});

const downloadTaskAttachment = asyncHandler(async (req, res) => {
  const file = await taskService.getAuthorizedTaskAttachment(
    req.params.id,
    req.params.fileId,
    req.user
  );
  return res.download(file.path, file.originalName);
});

module.exports = {
  listManageTasks,
  showCreateTask,
  createTask,
  showTaskDetail,
  showEditTask,
  updateTask,
  publishTask,
  closeTask,
  deleteTask,
  listInternTasks,
  showInternTaskDetail,
  downloadTaskAttachment,
};
