const taskService = require('../services/taskService');
const submissionService = require('../services/submissionService');
const evaluationService = require('../services/evaluationService');
const notificationService = require('../services/notificationService');
const certificateService = require('../services/certificateService');
const { removePrivateFiles } = require('../middleware/submissionUploadMiddleware');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

// --- Tasks ---
const listTasks = asyncHandler(async (req, res) => {
  const result = await taskService.listTasksForUser(req.user, req.query);
  return res.status(200).json({ success: true, data: result });
});

const getTask = asyncHandler(async (req, res) => {
  const result = await taskService.getTaskDetailForUser(req.params.id, req.user);
  return res.status(200).json({ success: true, data: result });
});

const createTask = asyncHandler(async (req, res, next) => {
  if (req.fileValidationError) {
    removePrivateFiles(req.uploadedPrivateFiles);
    return next(new AppError(req.fileValidationError, 422, { code: 'INVALID_ATTACHMENT' }));
  }
  const task = await taskService.createTask(
    req.body,
    req.user,
    req.uploadedPrivateFiles || []
  );
  return res.status(201).json({ success: true, message: 'Task created.', data: { task } });
});

const updateTask = asyncHandler(async (req, res, next) => {
  if (req.fileValidationError) {
    removePrivateFiles(req.uploadedPrivateFiles);
    return next(new AppError(req.fileValidationError, 422, { code: 'INVALID_ATTACHMENT' }));
  }
  const task = await taskService.updateTask(
    req.params.id,
    req.body,
    req.user,
    req.uploadedPrivateFiles || []
  );
  return res.status(200).json({ success: true, message: 'Task updated.', data: { task } });
});

const deleteTask = asyncHandler(async (req, res) => {
  await taskService.deleteTask(req.params.id, req.user);
  return res.status(200).json({ success: true, message: 'Task deleted.' });
});

const assignTask = asyncHandler(async (req, res) => {
  const task = await taskService.assignInternsToTask(
    req.params.id,
    req.body.assignedInterns || [],
    req.user
  );
  return res.status(200).json({ success: true, message: 'Interns assigned.', data: { task } });
});

const downloadTaskAttachment = asyncHandler(async (req, res) => {
  const file = await taskService.getAuthorizedTaskAttachment(
    req.params.id,
    req.params.fileId,
    req.user
  );
  return res.download(file.path, file.originalName);
});

// --- Submissions ---
const submitTask = asyncHandler(async (req, res, next) => {
  if (req.fileValidationError) {
    removePrivateFiles(req.uploadedPrivateFiles);
    return next(new AppError(req.fileValidationError, 422, { code: 'INVALID_FILE' }));
  }
  const submission = await submissionService.submitOrResubmitTask({
    taskId: req.params.id,
    internId: req.user._id,
    submissionText: req.body.submissionText,
    submissionUrl: req.body.submissionUrl,
    files: req.uploadedPrivateFiles || [],
  });
  return res.status(201).json({
    success: true,
    message: 'Submission saved.',
    data: { submission },
  });
});

const updateSubmission = asyncHandler(async (req, res, next) => {
  if (req.fileValidationError) {
    removePrivateFiles(req.uploadedPrivateFiles);
    return next(new AppError(req.fileValidationError, 422, { code: 'INVALID_FILE' }));
  }
  const { submission: existing } = await submissionService.getSubmissionDetailForUser(
    req.params.id,
    req.user
  );
  const submission = await submissionService.submitOrResubmitTask({
    taskId: existing.task._id,
    internId: req.user._id,
    submissionText: req.body.submissionText,
    submissionUrl: req.body.submissionUrl,
    files: req.uploadedPrivateFiles || [],
  });
  return res.status(200).json({
    success: true,
    message: 'Submission updated.',
    data: { submission },
  });
});

const getMySubmissions = asyncHandler(async (req, res) => {
  const result = await submissionService.listMySubmissions(req.user._id, req.query);
  return res.status(200).json({ success: true, data: result });
});

const getSubmission = asyncHandler(async (req, res) => {
  const result = await submissionService.getSubmissionDetailForUser(req.params.id, req.user);
  return res.status(200).json({ success: true, data: result });
});

const downloadSubmissionFile = asyncHandler(async (req, res) => {
  const file = await submissionService.getAuthorizedSubmissionFile(
    req.params.id,
    req.params.fileId,
    req.user
  );
  return res.download(file.path, file.originalName);
});

// --- Reviews & Evaluations ---
const getPendingReviews = asyncHandler(async (req, res) => {
  const result = await evaluationService.listPendingReviewsForUser(req.user, req.query);
  return res.status(200).json({ success: true, data: result });
});

const reviewSubmission = asyncHandler(async (req, res) => {
  const submission = await evaluationService.reviewSubmission(
    req.params.id,
    { status: req.body.status, reviewRemarks: req.body.reviewRemarks },
    req.user
  );
  return res.status(200).json({
    success: true,
    message: 'Submission reviewed.',
    data: { submission },
  });
});

const evaluateSubmission = asyncHandler(async (req, res) => {
  const evaluation = await evaluationService.evaluateSubmission(
    req.params.id,
    req.body,
    req.user
  );
  return res.status(201).json({
    success: true,
    message: 'Evaluation completed.',
    data: { evaluation },
  });
});

const getMyEvaluations = asyncHandler(async (req, res) => {
  const result = await evaluationService.listMyEvaluations(req.user._id, req.query);
  return res.status(200).json({ success: true, data: result });
});

// --- Notifications ---
const getNotifications = asyncHandler(async (req, res) => {
  const result = await notificationService.listUserNotifications(req.user._id, req.query);
  return res.status(200).json({ success: true, data: result });
});

const markNotificationRead = asyncHandler(async (req, res) => {
  const notification = await notificationService.markAsRead(req.params.id, req.user._id);
  return res.status(200).json({ success: true, data: { notification } });
});

const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const count = await notificationService.markAllAsRead(req.user._id);
  return res.status(200).json({ success: true, data: { updated: count } });
});

// --- Certificates ---
const getMyCertificates = asyncHandler(async (req, res) => {
  const certificates = await certificateService.listInternCertificates(req.user._id);
  return res.status(200).json({ success: true, data: { certificates } });
});

const getCertificate = asyncHandler(async (req, res) => {
  const certificate = await certificateService.getCertificateForUser(req.params.id, req.user);
  return res.status(200).json({ success: true, data: { certificate } });
});

const downloadCertificate = asyncHandler(async (req, res) => {
  const { filePath, downloadName } = await certificateService.getAuthorizedCertificatePdf(
    req.params.id,
    req.user
  );
  return res.download(filePath, downloadName);
});

const revokeCertificate = asyncHandler(async (req, res) => {
  const certificate = await certificateService.revokeCertificate(
    req.params.id,
    req.body.reason,
    req.user
  );
  return res.status(200).json({
    success: true,
    message: 'Certificate revoked.',
    data: { certificate },
  });
});

const verifyCertificate = asyncHandler(async (req, res, next) => {
  const verification = await certificateService.verifyPublicCertificate(req.params.certificateId);
  if (!verification) {
    return next(new AppError('Certificate not found.', 404, { code: 'NOT_FOUND' }));
  }
  return res.status(200).json({ success: true, data: { verification } });
});

module.exports = {
  listTasks,
  getTask,
  createTask,
  updateTask,
  deleteTask,
  assignTask,
  downloadTaskAttachment,
  submitTask,
  updateSubmission,
  getMySubmissions,
  getSubmission,
  downloadSubmissionFile,
  getPendingReviews,
  reviewSubmission,
  evaluateSubmission,
  getMyEvaluations,
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getMyCertificates,
  getCertificate,
  downloadCertificate,
  revokeCertificate,
  verifyCertificate,
};
