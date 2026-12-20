const mongoose = require('mongoose');
const TaskSubmission = require('../models/TaskSubmission');
const TaskEvaluation = require('../models/TaskEvaluation');
const InternshipTask = require('../models/InternshipTask');
const {
  ROLES,
  SUBMISSION_STATUSES,
  ALLOWED_SUBMISSION_REVIEW_TRANSITIONS,
  EVALUATION_RESULT_LIST,
  NOTIFICATION_TYPES,
} = require('../config/constants');
const AppError = require('../utils/AppError');
const notificationService = require('./notificationService');
const taskService = require('./taskService');
const submissionService = require('./submissionService');

function assertValidObjectId(id, message = 'Invalid identifier.') {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(message, 400, { code: 'INVALID_ID' });
  }
}

async function listPendingReviewsForUser(user, { status = '', page = 1, limit = 10 } = {}) {
  const query = {};

  if (status) {
    query.status = status;
  } else {
    query.status = {
      $in: [
        SUBMISSION_STATUSES.SUBMITTED,
        SUBMISSION_STATUSES.UNDER_REVIEW,
        SUBMISSION_STATUSES.RESUBMISSION_REQUIRED,
      ],
    };
  }

  if (user.role === ROLES.MENTOR) {
    const authorizedInternshipIds = await taskService.getMentorAuthorizedInternshipIds(user._id);
    const mentorTasks = await InternshipTask.find({
      $or: [
        { assignedMentor: user._id },
        { assignedBy: user._id },
        { internship: { $in: authorizedInternshipIds } },
      ],
    })
      .select('_id')
      .lean();
    query.task = { $in: mentorTasks.map((t) => t._id) };
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const requestedPage = Math.max(Number(page) || 1, 1);

  const total = await TaskSubmission.countDocuments(query);
  const totalPages = Math.max(Math.ceil(total / safeLimit), 1);
  const currentPage = Math.min(requestedPage, totalPages);
  const skip = (currentPage - 1) * safeLimit;

  const submissions = await TaskSubmission.find(query)
    .populate({
      path: 'task',
      select: 'title dueDate priority internship',
      populate: { path: 'internship', select: 'title' },
    })
    .populate('intern', 'name email')
    .sort({ submittedAt: -1 })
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

async function reviewSubmission(submissionId, { status: newStatus, reviewRemarks = '' }, reviewer) {
  assertValidObjectId(submissionId, 'Invalid submission identifier.');

  if (reviewer.role !== ROLES.ADMIN && reviewer.role !== ROLES.MENTOR) {
    throw new AppError('Only administrators or mentors can review submissions.', 403, {
      code: 'FORBIDDEN',
    });
  }

  const submission = await TaskSubmission.findById(submissionId).populate({
    path: 'task',
    select: 'title internship assignedMentor',
  });

  if (!submission) {
    throw new AppError('Submission not found.', 404, { code: 'NOT_FOUND' });
  }

  await submissionService.assertSubmissionAccess(submission, reviewer);

  const allowed = ALLOWED_SUBMISSION_REVIEW_TRANSITIONS[submission.status] || [];
  if (!allowed.includes(newStatus)) {
    throw new AppError(
      `Invalid submission review transition from ${submission.status} to ${newStatus}.`,
      400,
      { code: 'INVALID_STATUS_TRANSITION' }
    );
  }

  if (
    (newStatus === SUBMISSION_STATUSES.REJECTED ||
      newStatus === SUBMISSION_STATUSES.RESUBMISSION_REQUIRED) &&
    !String(reviewRemarks || '').trim()
  ) {
    throw new AppError('Review remarks are required when requesting resubmission or rejecting.', 422, {
      code: 'REMARKS_REQUIRED',
    });
  }

  submission.status = newStatus;
  submission.reviewRemarks = String(reviewRemarks || '').trim();
  submission.reviewedBy = reviewer._id;
  submission.reviewedAt = new Date();
  await submission.save();

  const isResubmit = newStatus === SUBMISSION_STATUSES.RESUBMISSION_REQUIRED;
  await notificationService.createNotification({
    recipient: submission.intern,
    title: isResubmit
      ? `Resubmission Requested: ${submission.task.title}`
      : `Submission ${newStatus}: ${submission.task.title}`,
    message: submission.reviewRemarks
      ? `Feedback: ${submission.reviewRemarks}`
      : `Your submission for "${submission.task.title}" was marked ${newStatus}.`,
    type: isResubmit
      ? NOTIFICATION_TYPES.RESUBMISSION_REQUESTED
      : NOTIFICATION_TYPES.SUBMISSION_REVIEWED,
    relatedEntityType: 'TaskSubmission',
    relatedEntityId: submission._id,
    actionUrl: `/intern/submissions/${submission._id}`,
  });

  return submission.toObject();
}

async function evaluateSubmission(
  submissionId,
  {
    score,
    maxScore = 100,
    criteria = [],
    strengths = '',
    improvements = '',
    overallFeedback = '',
    result,
  },
  evaluator
) {
  assertValidObjectId(submissionId, 'Invalid submission identifier.');

  if (evaluator.role !== ROLES.ADMIN && evaluator.role !== ROLES.MENTOR) {
    throw new AppError('Only administrators or mentors can evaluate submissions.', 403, {
      code: 'FORBIDDEN',
    });
  }

  const submission = await TaskSubmission.findById(submissionId).populate({
    path: 'task',
    select: 'title internship assignedMentor',
  });

  if (!submission) {
    throw new AppError('Submission not found.', 404, { code: 'NOT_FOUND' });
  }

  await submissionService.assertSubmissionAccess(submission, evaluator);

  const numericMax = Number(maxScore || 100);
  const numericScore = Number(score);

  if (Number.isNaN(numericMax) || numericMax < 1) {
    throw new AppError('Maximum score must be at least 1.', 400, { code: 'INVALID_MAX_SCORE' });
  }
  if (Number.isNaN(numericScore) || numericScore < 0 || numericScore > numericMax) {
    throw new AppError(`Score must be between 0 and ${numericMax}.`, 400, {
      code: 'INVALID_SCORE',
    });
  }

  if (!EVALUATION_RESULT_LIST.includes(result)) {
    throw new AppError('Evaluation result must be PASS, NEEDS_IMPROVEMENT, or FAIL.', 400, {
      code: 'INVALID_RESULT',
    });
  }

  const sanitizedCriteria = Array.isArray(criteria)
    ? criteria
        .filter((c) => c && c.name)
        .map((c) => {
          const cMax = Number(c.maxScore || 0);
          const cScore = Number(c.score || 0);
          if (cMax < 1 || cScore < 0 || cScore > cMax) {
            throw new AppError(`Invalid score range for criterion "${c.name}".`, 400, {
              code: 'INVALID_CRITERION_SCORE',
            });
          }
          return {
            name: String(c.name).trim(),
            score: cScore,
            maxScore: cMax,
            remarks: String(c.remarks || '').trim(),
          };
        })
    : [];

  const criteriaMaxTotal = sanitizedCriteria.reduce((acc, c) => acc + c.maxScore, 0);
  if (sanitizedCriteria.length > 0 && criteriaMaxTotal > numericMax) {
    throw new AppError(
      `Sum of criteria max scores (${criteriaMaxTotal}) exceeds evaluation maxScore (${numericMax}).`,
      400,
      { code: 'CRITERIA_TOTAL_EXCEEDED' }
    );
  }

  let evaluation = await TaskEvaluation.findOne({ submission: submission._id });
  if (!evaluation) {
    evaluation = await TaskEvaluation.create({
      task: submission.task._id,
      submission: submission._id,
      intern: submission.intern,
      evaluator: evaluator._id,
      score: numericScore,
      maxScore: numericMax,
      criteria: sanitizedCriteria,
      strengths: String(strengths || '').trim(),
      improvements: String(improvements || '').trim(),
      overallFeedback: String(overallFeedback || '').trim(),
      result,
      evaluatedAt: new Date(),
    });
  } else {
    evaluation.evaluationHistory.push({
      score: evaluation.score,
      maxScore: evaluation.maxScore,
      result: evaluation.result,
      overallFeedback: evaluation.overallFeedback,
      evaluator: evaluation.evaluator,
      evaluatedAt: evaluation.evaluatedAt,
    });

    evaluation.evaluator = evaluator._id;
    evaluation.score = numericScore;
    evaluation.maxScore = numericMax;
    evaluation.criteria = sanitizedCriteria;
    evaluation.strengths = String(strengths || '').trim();
    evaluation.improvements = String(improvements || '').trim();
    evaluation.overallFeedback = String(overallFeedback || '').trim();
    evaluation.result = result;
    evaluation.evaluatedAt = new Date();
    await evaluation.save();
  }

  await notificationService.createNotification({
    recipient: submission.intern,
    title: `Evaluation Completed: ${submission.task.title}`,
    message: `You received ${numericScore}/${numericMax} (${result}) on "${submission.task.title}".`,
    type: NOTIFICATION_TYPES.EVALUATION_COMPLETED,
    relatedEntityType: 'TaskEvaluation',
    relatedEntityId: evaluation._id,
    actionUrl: `/intern/submissions/${submission._id}`,
  });

  return evaluation.toObject();
}

async function listMyEvaluations(internId, { page = 1, limit = 10 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const requestedPage = Math.max(Number(page) || 1, 1);

  const total = await TaskEvaluation.countDocuments({ intern: internId });
  const totalPages = Math.max(Math.ceil(total / safeLimit), 1);
  const currentPage = Math.min(requestedPage, totalPages);
  const skip = (currentPage - 1) * safeLimit;

  const evaluations = await TaskEvaluation.find({ intern: internId })
    .populate('task', 'title dueDate')
    .populate('evaluator', 'name email')
    .sort({ evaluatedAt: -1 })
    .skip(skip)
    .limit(safeLimit)
    .lean();

  return {
    evaluations,
    pagination: {
      total,
      page: currentPage,
      limit: safeLimit,
      totalPages,
      hasPrev: currentPage > 1,
      hasNext: currentPage < totalPages,
    },
  };
}

module.exports = {
  listPendingReviewsForUser,
  reviewSubmission,
  evaluateSubmission,
  listMyEvaluations,
};
