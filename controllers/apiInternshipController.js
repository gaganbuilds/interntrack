const internshipService = require('../services/internshipService');
const { ROLES } = require('../config/constants');
const asyncHandler = require('../utils/asyncHandler');

const listInternships = asyncHandler(async (req, res) => {
  const { search, domain, workMode, stipendType, status, page, limit } = req.query;

  // Admin API callers can query all statuses; public/intern/mentor callers only see PUBLISHED
  const isAdmin = req.user && req.user.role === ROLES.ADMIN && req.query.scope === 'admin';
  const result = isAdmin
    ? await internshipService.listAdminInternships({ search, status, domain, workMode, page, limit })
    : await internshipService.listPublicInternships({ search, domain, workMode, stipendType, page, limit });

  return res.status(200).json({
    success: true,
    data: result,
  });
});

const getInternship = asyncHandler(async (req, res) => {
  const includeAll = Boolean(req.user && req.user.role === ROLES.ADMIN);
  const internship = await internshipService.getInternshipByIdOrSlugForApi(req.params.id, includeAll);

  return res.status(200).json({
    success: true,
    data: { internship },
  });
});

const createInternship = asyncHandler(async (req, res) => {
  const internship = await internshipService.createInternship(req.body, req.user._id);

  return res.status(201).json({
    success: true,
    message: 'Internship created successfully.',
    data: { internship },
  });
});

const updateInternship = asyncHandler(async (req, res) => {
  const internship = await internshipService.updateInternship(req.params.id, req.body);

  return res.status(200).json({
    success: true,
    message: 'Internship updated successfully.',
    data: { internship },
  });
});

const deleteInternship = asyncHandler(async (req, res) => {
  await internshipService.deleteInternship(req.params.id);

  return res.status(200).json({
    success: true,
    message: 'Internship deleted successfully.',
  });
});

module.exports = {
  listInternships,
  getInternship,
  createInternship,
  updateInternship,
  deleteInternship,
};
