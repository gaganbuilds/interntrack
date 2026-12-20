const { validationResult } = require('express-validator');
const evaluationService = require('../services/evaluationService');
const submissionService = require('../services/submissionService');
const {
  SUBMISSION_STATUS_LIST,
  ALLOWED_SUBMISSION_REVIEW_TRANSITIONS,
  EVALUATION_RESULT_LIST,
} = require('../config/constants');
const asyncHandler = require('../utils/asyncHandler');

const listReviews = asyncHandler(async (req, res) => {
  const { status, page } = req.query;
  const result = await evaluationService.listPendingReviewsForUser(req.user, {
    status,
    page,
    limit: 10,
  });

  res.render('reviews/index', {
    title: 'Submission Reviews',
    breadcrumbs: [
      { label: 'Dashboard', href: '/dashboard' },
      { label: 'Reviews', href: null },
    ],
    statuses: SUBMISSION_STATUS_LIST,
    ...result,
  });
});

const showReviewDetail = asyncHandler(async (req, res) => {
  const { submission, evaluation } = await submissionService.getSubmissionDetailForUser(
    req.params.id,
    req.user
  );
  const allowedTransitions = ALLOWED_SUBMISSION_REVIEW_TRANSITIONS[submission.status] || [];

  res.render('reviews/show', {
    title: `Review: ${submission.task ? submission.task.title : 'Submission'}`,
    breadcrumbs: [
      { label: 'Dashboard', href: '/dashboard' },
      { label: 'Reviews', href: '/reviews' },
      { label: submission.intern ? submission.intern.name : 'Submission', href: null },
    ],
    submission,
    evaluation,
    allowedTransitions,
    results: EVALUATION_RESULT_LIST,
  });
});

const submitReview = asyncHandler(async (req, res) => {
  const validation = validationResult(req);
  if (!validation.isEmpty()) {
    req.flash('error', validation.array({ onlyFirstError: true })[0].msg);
    return res.redirect(`/reviews/submissions/${req.params.id}`);
  }

  try {
    const updated = await evaluationService.reviewSubmission(
      req.params.id,
      {
        status: req.body.status,
        reviewRemarks: req.body.reviewRemarks,
      },
      req.user
    );
    req.flash('success', `Submission marked as ${updated.status}.`);
  } catch (err) {
    req.flash('error', err.message);
  }

  return res.redirect(`/reviews/submissions/${req.params.id}`);
});

const submitEvaluation = asyncHandler(async (req, res) => {
  const validation = validationResult(req);
  if (!validation.isEmpty()) {
    req.flash('error', validation.array({ onlyFirstError: true })[0].msg);
    return res.redirect(`/reviews/submissions/${req.params.id}`);
  }

  try {
    await evaluationService.evaluateSubmission(
      req.params.id,
      {
        score: req.body.score,
        maxScore: req.body.maxScore || 100,
        strengths: req.body.strengths,
        improvements: req.body.improvements,
        overallFeedback: req.body.overallFeedback,
        result: req.body.result,
      },
      req.user
    );
    req.flash('success', 'Evaluation saved and intern notified.');
  } catch (err) {
    req.flash('error', err.message);
  }

  return res.redirect(`/reviews/submissions/${req.params.id}`);
});

const listMyEvaluations = asyncHandler(async (req, res) => {
  const result = await evaluationService.listMyEvaluations(req.user._id, {
    page: req.query.page,
    limit: 10,
  });

  res.render('evaluations/index', {
    title: 'My Evaluations',
    breadcrumbs: [
      { label: 'Dashboard', href: '/intern/dashboard' },
      { label: 'Evaluations', href: null },
    ],
    ...result,
  });
});

module.exports = {
  listReviews,
  showReviewDetail,
  submitReview,
  submitEvaluation,
  listMyEvaluations,
};
