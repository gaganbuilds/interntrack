const mongoose = require('mongoose');
const fs = require('fs');
const InternshipTask = require('../models/InternshipTask');
const TaskSubmission = require('../models/TaskSubmission');
const TaskEvaluation = require('../models/TaskEvaluation');
const InternshipEnrollment = require('../models/InternshipEnrollment');
const {
  ROLES,
  TASK_STATUSES,
  SUBMISSION_STATUSES,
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

function validateSubmissionUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch (_err) {
    throw new AppError('Submission URL must be a valid http or https URL.', 400, {
      code: 'INVALID_URL',
    });
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new AppError('Submission URL must use http or https protocol.', 400, {
      code: 'INVALID_URL',
    });
  }
  return trimmed;
}

async function submitOrResubmitTask({
  taskId,
  internId,
  submissionText = '',
  submissionUrl = '',
  files = [],
}) {
  try {
    assertValidObjectId(taskId, 'Invalid task identifier.');

    const task = await InternshipTask.findById(taskId).lean();
    if (!task) {
      throw new AppError('Task not found.', 404, { code: 'NOT_FOUND' });
    }

    const isAssigned = (task.assignedInterns || []).some(
      (id) => String(id) === String(internId)
    );
    if (!isAssigned) {
      throw new AppError('You are not assigned to this task.', 403, { code: 'FORBIDDEN' });
    }

    if (task.status !== TASK_STATUSES.PUBLISHED) {
      throw new AppError('Submissions are only accepted for PUBLISHED tasks.', 400, {
        code: 'TASK_NOT_PUBLISHED',
      });
    }

    if (new Date() > new Date(task.dueDate)) {
      throw new AppError('The deadline for this task has passed.', 400, {
        code: 'DEADLINE_PASSED',
      });
    }

    const cleanUrl = validateSubmissionUrl(submissionUrl);
    const cleanText = String(submissionText || '').trim();

    if (!cleanText && !cleanUrl && files.length === 0) {
      throw new AppError(
        'Please provide submission text, a project URL, or at least one file.',
        422,
        { code: 'EMPTY_SUBMISSION' }
      );
    }

    const existing = await TaskSubmission.findOne({ task: task._id, intern: internId });

    let submission;
    if (!existing) {
      submission = await TaskSubmission.create({
        task: task._id,
        intern: internId,
        submissionText: cleanText,
        submissionUrl: cleanUrl,
        submissionFiles: files,
        status: SUBMISSION_STATUSES.SUBMITTED,
        submittedAt: new Date(),
        lastUpdatedAt: new Date(),
        version: 1,
      });
    } else {
      if (
        existing.status === SUBMISSION_STATUSES.APPROVED ||
        existing.status === SUBMISSION_STATUSES.REJECTED
      ) {
        throw new AppError(
          `Cannot modify a submission with status ${existing.status} unless resubmission is requested.`,
          400,
          { code: 'SUBMISSION_LOCKED' }
        );
      }

      existing.versionHistory.push({
        version: existing.version,
        submissionText: existing.submissionText,
        submissionUrl: existing.submissionUrl,
        submissionFiles: existing.submissionFiles,
        submittedAt: existing.lastUpdatedAt || existing.submittedAt,
      });

      existing.version += 1;
      existing.submissionText = cleanText || existing.submissionText;
      existing.submissionUrl = cleanUrl || existing.submissionUrl;
      if (files.length > 0) {
        existing.submissionFiles = [...existing.submissionFiles, ...files];
      }
      existing.status = SUBMISSION_STATUSES.SUBMITTED;
      existing.lastUpdatedAt = new Date();
      await existing.save();
      submission = existing;
    }

    const reviewerId = task.assignedMentor || task.assignedBy;
    if (reviewerId) {
      await notificationService.createNotification({
        recipient: reviewerId,
        title: `Submission Received: ${task.title}`,
        message: `An intern submitted work (v${submission.version}) for "${task.title}".`,
        type: NOTIFICATION_TYPES.SUBMISSION_RECEIVED,
        relatedEntityType: 'TaskSubmission',
        relatedEntityId: submission._id,
        actionUrl: `/reviews/submissions/${submission._id}`,
      });
    }

    return submission.toObject();
  } catch (err) {
    removePrivateFiles(files);
    throw err;
  }
}

async function listMySubmissions(internId, { status = '', page = 1, limit = 10 } = {}) {
  const query = { intern: internId };
  if (status) {
    query.status = status;
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const requestedPage = Math.max(Number(page) || 1, 1);

  const total = await TaskSubmission.countDocuments(query);
  const totalPages = Math.max(Math.ceil(total / safeLimit), 1);
  const currentPage = Math.min(requestedPage, totalPages);
  const skip = (currentPage - 1) * safeLimit;

  const submissions = await TaskSubmission.find(query)
    .populate('task', 'title dueDate priority status internship')
    .sort({ lastUpdatedAt: -1 })
    .skip(skip)
    .limit(safeLimit)
    .lean();

  return {
    submissions,
    pagination: {
      total,
      page: currentPage,
      limit: safeLimit,
      totalPages,
      hasPrev: currentPage > 1,
      hasNext: currentPage < totalPages,
    },
    filters: { status },
  };
}

async function assertSubmissionAccess(submission, user) {
  if (user.role === ROLES.ADMIN) {
    return true;
  }

  const internId = submission.intern._id ? submission.intern._id : submission.intern;
  if (user.role === ROLES.INTERN && String(internId) === String(user._id)) {
    return true;
  }

  if (user.role === ROLES.MENTOR) {
    const task = submission.task;
    if (task && task.assignedMentor && String(task.assignedMentor) === String(user._id)) {
      return true;
    }

    if (task && task.internship) {
      const enrollment = await InternshipEnrollment.findOne({
        internship: task.internship._id || task.internship,
        intern: internId,
        mentor: user._id,
      })
        .select('_id')
        .lean();

      if (enrollment) {
        return true;
      }
    }
  }

  throw new AppError('You do not have permission to access this submission.', 403, {
    code: 'FORBIDDEN',
  });
}

async function getSubmissionDetailForUser(submissionId, user) {
  assertValidObjectId(submissionId, 'Invalid submission identifier.');

  const submission = await TaskSubmission.findById(submissionId)
    .populate({
      path: 'task',
      select: 'title description instructions dueDate priority status internship assignedMentor',
      populate: { path: 'internship', select: 'title slug' },
    })
    .populate('intern', 'name email profileImage')
    .populate('reviewedBy', 'name email')
    .lean();

  if (!submission) {
    throw new AppError('Submission not found.', 404, { code: 'NOT_FOUND' });
  }

  await assertSubmissionAccess(submission, user);

  const evaluation = await TaskEvaluation.findOne({ submission: submission._id })
    .populate('evaluator', 'name email')
    .lean();

  return { submission, evaluation };
}

async function getAuthorizedSubmissionFile(submissionId, fileId, user) {
  const { submission } = await getSubmissionDetailForUser(submissionId, user);
  const file = (submission.submissionFiles || []).find((f) => f.fileId === fileId);

  if (!file || !file.path || !fs.existsSync(file.path)) {
    throw new AppError('Submission file not found.', 404, { code: 'FILE_NOT_FOUND' });
  }

  return file;
}

module.exports = {
  submitOrResubmitTask,
  listMySubmissions,
  assertSubmissionAccess,
  getSubmissionDetailForUser,
  getAuthorizedSubmissionFile,
};
