const { validationResult } = require('express-validator');
const submissionService = require('../services/submissionService');
const { SUBMISSION_STATUS_LIST } = require('../config/constants');
const { removePrivateFiles } = require('../middleware/submissionUploadMiddleware');
const asyncHandler = require('../utils/asyncHandler');

const submitTask = asyncHandler(async (req, res) => {
  const validation = validationResult(req);
  const errors = validation.isEmpty()
    ? []
    : validation.array({ onlyFirstError: true }).map((e) => e.msg);
  if (req.fileValidationError) errors.unshift(req.fileValidationError);

  const files = req.uploadedPrivateFiles || [];
  if (errors.length > 0) {
    removePrivateFiles(files);
    req.flash('error', errors[0]);
    return res.redirect(`/intern/tasks/${req.params.id}`);
  }

  try {
    const submission = await submissionService.submitOrResubmitTask({
      taskId: req.params.id,
      internId: req.user._id,
      submissionText: req.body.submissionText,
      submissionUrl: req.body.submissionUrl,
      files,
    });
    req.flash('success', `Submission v${submission.version} saved successfully.`);
    return res.redirect(`/intern/submissions/${submission._id}`);
  } catch (err) {
    req.flash('error', err.message);
    return res.redirect(`/intern/tasks/${req.params.id}`);
  }
});

const listMySubmissions = asyncHandler(async (req, res) => {
  const { status, page } = req.query;
  const result = await submissionService.listMySubmissions(req.user._id, {
    status,
    page,
    limit: 10,
  });

  res.render('submissions/index', {
    title: 'My Submissions',
    breadcrumbs: [
      { label: 'Dashboard', href: '/intern/dashboard' },
      { label: 'My Submissions', href: null },
    ],
    statuses: SUBMISSION_STATUS_LIST,
    ...result,
  });
});

const showMySubmission = asyncHandler(async (req, res) => {
  const { submission, evaluation } = await submissionService.getSubmissionDetailForUser(
    req.params.id,
    req.user
  );

  res.render('submissions/show', {
    title: `Submission: ${submission.task ? submission.task.title : 'Details'}`,
    breadcrumbs: [
      { label: 'Dashboard', href: '/intern/dashboard' },
      { label: 'My Submissions', href: '/intern/submissions' },
      { label: `v${submission.version}`, href: null },
    ],
    submission,
    evaluation,
  });
});

const downloadSubmissionFile = asyncHandler(async (req, res) => {
  const file = await submissionService.getAuthorizedSubmissionFile(
    req.params.id,
    req.params.fileId,
    req.user
  );
  return res.download(file.path, file.originalName);
});

module.exports = {
  submitTask,
  listMySubmissions,
  showMySubmission,
  downloadSubmissionFile,
};
