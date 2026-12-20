const applicationService = require('../services/applicationService');
const { removePrivateResume } = require('../middleware/resumeUploadMiddleware');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const applyToInternship = asyncHandler(async (req, res, next) => {
  if (req.fileValidationError) {
    if (req.file) removePrivateResume(req.file.path);
    return next(new AppError(req.fileValidationError, 422, { code: 'INVALID_RESUME' }));
  }

  const application = await applicationService.submitApplication({
    internshipId: req.params.id,
    applicantId: req.user._id,
    resumeFile: req.file,
    coverLetter: req.body.coverLetter,
    relevantSkills: req.body.relevantSkills,
  });

  return res.status(201).json({
    success: true,
    message: 'Application submitted successfully.',
    data: { application },
  });
});

const getMyApplications = asyncHandler(async (req, res) => {
  const { status, page, limit } = req.query;
  const result = await applicationService.listInternApplications(req.user._id, {
    status,
    page,
    limit,
  });

  return res.status(200).json({
    success: true,
    data: result,
  });
});

const getApplicationById = asyncHandler(async (req, res) => {
  const application = await applicationService.getApplicationForUser(req.params.id, req.user);

  return res.status(200).json({
    success: true,
    data: { application },
  });
});

const listAdminApplications = asyncHandler(async (req, res) => {
  const { internshipId, status, search, page, limit } = req.query;
  const result = await applicationService.listAdminApplications({
    internshipId,
    status,
    search,
    page,
    limit,
  });

  return res.status(200).json({
    success: true,
    data: result,
  });
});

const updateApplicationStatus = asyncHandler(async (req, res) => {
  const application = await applicationService.updateApplicationStatus(
    req.params.id,
    {
      status: req.body.status,
      adminRemarks: req.body.adminRemarks,
    },
    req.user._id
  );

  return res.status(200).json({
    success: true,
    message: 'Application status updated.',
    data: { application },
  });
});

const assignMentor = asyncHandler(async (req, res) => {
  const application = await applicationService.assignMentorToApplication(
    req.params.id,
    req.body.mentorId,
    req.user._id
  );

  return res.status(200).json({
    success: true,
    message: 'Mentor assigned successfully.',
    data: { application },
  });
});

module.exports = {
  applyToInternship,
  getMyApplications,
  getApplicationById,
  listAdminApplications,
  updateApplicationStatus,
  assignMentor,
};
