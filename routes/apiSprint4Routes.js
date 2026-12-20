const express = require('express');
const apiSprint4Controller = require('../controllers/apiSprint4Controller');
const {
  verifyJWT,
  requireActiveAccount,
  requireRole,
} = require('../middleware/authMiddleware');
const { handleApiValidation } = require('../middleware/validateMiddleware');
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

const managerApiGuards = [verifyJWT, requireActiveAccount, requireRole(ROLES.ADMIN, ROLES.MENTOR)];
const internApiGuards = [verifyJWT, requireActiveAccount, requireRole(ROLES.INTERN)];
const adminApiGuards = [verifyJWT, requireActiveAccount, requireRole(ROLES.ADMIN)];

// Tasks
router.get('/tasks', verifyJWT, requireActiveAccount, apiSprint4Controller.listTasks);
router.get('/tasks/:id', verifyJWT, requireActiveAccount, apiSprint4Controller.getTask);
router.post(
  '/tasks',
  ...managerApiGuards,
  uploadTaskAttachments,
  taskValidation,
  handleApiValidation,
  apiSprint4Controller.createTask
);
router.patch(
  '/tasks/:id',
  ...managerApiGuards,
  uploadTaskAttachments,
  apiSprint4Controller.updateTask
);
router.delete('/tasks/:id', ...managerApiGuards, apiSprint4Controller.deleteTask);
router.post('/tasks/:id/assign', ...managerApiGuards, apiSprint4Controller.assignTask);
router.get(
  '/tasks/:id/attachments/:fileId',
  verifyJWT,
  requireActiveAccount,
  apiSprint4Controller.downloadTaskAttachment
);

// Submissions
router.post(
  '/tasks/:id/submit',
  ...internApiGuards,
  submissionLimiter,
  uploadSubmissionFiles,
  submissionValidation,
  handleApiValidation,
  apiSprint4Controller.submitTask
);
router.get('/submissions/my', ...internApiGuards, apiSprint4Controller.getMySubmissions);
router.get('/submissions/:id', verifyJWT, requireActiveAccount, apiSprint4Controller.getSubmission);
router.patch(
  '/submissions/:id',
  ...internApiGuards,
  submissionLimiter,
  uploadSubmissionFiles,
  submissionValidation,
  handleApiValidation,
  apiSprint4Controller.updateSubmission
);
router.get(
  '/submissions/:id/files/:fileId',
  verifyJWT,
  requireActiveAccount,
  apiSprint4Controller.downloadSubmissionFile
);

// Reviews & Evaluations
router.get('/reviews/pending', ...managerApiGuards, apiSprint4Controller.getPendingReviews);
router.patch(
  '/submissions/:id/review',
  ...managerApiGuards,
  evaluationLimiter,
  reviewSubmissionValidation,
  handleApiValidation,
  apiSprint4Controller.reviewSubmission
);
router.post(
  '/submissions/:id/evaluate',
  ...managerApiGuards,
  evaluationLimiter,
  evaluateSubmissionValidation,
  handleApiValidation,
  apiSprint4Controller.evaluateSubmission
);
router.get('/evaluations/my', ...internApiGuards, apiSprint4Controller.getMyEvaluations);

// Notifications
router.get('/notifications', verifyJWT, requireActiveAccount, apiSprint4Controller.getNotifications);
router.patch(
  '/notifications/:id/read',
  verifyJWT,
  requireActiveAccount,
  apiSprint4Controller.markNotificationRead
);
router.patch(
  '/notifications/read-all',
  verifyJWT,
  requireActiveAccount,
  apiSprint4Controller.markAllNotificationsRead
);

// Certificates (public verify first so it doesn't require JWT)
router.get('/certificates/verify/:certificateId', apiSprint4Controller.verifyCertificate);
router.get('/certificates/my', ...internApiGuards, apiSprint4Controller.getMyCertificates);
router.get('/certificates/:id', verifyJWT, requireActiveAccount, apiSprint4Controller.getCertificate);
router.get(
  '/certificates/:id/download',
  verifyJWT,
  requireActiveAccount,
  apiSprint4Controller.downloadCertificate
);
router.post(
  '/admin/certificates/:id/revoke',
  ...adminApiGuards,
  apiSprint4Controller.revokeCertificate
);

module.exports = router;
