const express = require('express');
const taskController = require('../controllers/taskController');
const submissionController = require('../controllers/submissionController');
const reviewController = require('../controllers/reviewController');
const {
  requireAuth,
  requireActiveAccount,
  requireRole,
} = require('../middleware/authMiddleware');
const { verifyCsrfToken } = require('../middleware/csrfMiddleware');
const {
  uploadTaskAttachments,
  uploadSubmissionFiles,
} = require('../middleware/submissionUploadMiddleware');
const {
  submissionLimiter,
  evaluationLimiter,
} = require('../middleware/rateLimitMiddleware');
const { ROLES } = require('../config/constants');
const {
  taskValidation,
  submissionValidation,
  reviewSubmissionValidation,
  evaluateSubmissionValidation,
} = require('../validators/taskValidator');

const router = express.Router();
const managerGuards = [requireAuth, requireActiveAccount, requireRole(ROLES.ADMIN, ROLES.MENTOR)];
const internGuards = [requireAuth, requireActiveAccount, requireRole(ROLES.INTERN)];

// Admin & Mentor Task Management
router.get('/tasks', ...managerGuards, taskController.listManageTasks);
router.get('/tasks/create', ...managerGuards, taskController.showCreateTask);
router.post(
  '/tasks',
  ...managerGuards,
  uploadTaskAttachments,
  verifyCsrfToken,
  taskValidation,
  taskController.createTask
);
router.get('/tasks/:id', ...managerGuards, taskController.showTaskDetail);
router.get('/tasks/:id/edit', ...managerGuards, taskController.showEditTask);
router.post(
  '/tasks/:id/update',
  ...managerGuards,
  uploadTaskAttachments,
  verifyCsrfToken,
  taskValidation,
  taskController.updateTask
);
router.post('/tasks/:id/publish', ...managerGuards, verifyCsrfToken, taskController.publishTask);
router.post('/tasks/:id/close', ...managerGuards, verifyCsrfToken, taskController.closeTask);
router.post('/tasks/:id/delete', ...managerGuards, verifyCsrfToken, taskController.deleteTask);

// Intern Tasks & Submissions
router.get('/intern/tasks', ...internGuards, taskController.listInternTasks);
router.get('/intern/tasks/:id', ...internGuards, taskController.showInternTaskDetail);
router.post(
  '/intern/tasks/:id/submit',
  ...internGuards,
  submissionLimiter,
  uploadSubmissionFiles,
  verifyCsrfToken,
  submissionValidation,
  submissionController.submitTask
);
router.get('/intern/submissions', ...internGuards, submissionController.listMySubmissions);
router.get('/intern/submissions/:id', ...internGuards, submissionController.showMySubmission);
router.get('/intern/evaluations', ...internGuards, reviewController.listMyEvaluations);

// Authenticated private task attachment & submission file downloads
router.get(
  '/tasks/:id/attachments/:fileId',
  requireAuth,
  requireActiveAccount,
  taskController.downloadTaskAttachment
);
router.get(
  '/submissions/:id/files/:fileId',
  requireAuth,
  requireActiveAccount,
  submissionController.downloadSubmissionFile
);

// Mentor & Admin Reviews and Evaluations
router.get('/reviews', ...managerGuards, reviewController.listReviews);
router.get('/reviews/submissions/:id', ...managerGuards, reviewController.showReviewDetail);
router.post(
  '/reviews/submissions/:id/status',
  ...managerGuards,
  evaluationLimiter,
  verifyCsrfToken,
  reviewSubmissionValidation,
  reviewController.submitReview
);
router.post(
  '/reviews/submissions/:id/evaluate',
  ...managerGuards,
  evaluationLimiter,
  verifyCsrfToken,
  evaluateSubmissionValidation,
  reviewController.submitEvaluation
);

module.exports = router;
