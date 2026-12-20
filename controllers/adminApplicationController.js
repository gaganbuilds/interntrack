const { validationResult } = require('express-validator');
const applicationService = require('../services/applicationService');
const User = require('../models/User');
const {
  ROLES,
  APPLICATION_STATUS_LIST,
  ALLOWED_APPLICATION_TRANSITIONS,
} = require('../config/constants');
const asyncHandler = require('../utils/asyncHandler');

const listApplications = asyncHandler(async (req, res) => {
  const { internshipId, status, search, page } = req.query;
  const result = await applicationService.listAdminApplications({
    internshipId,
    status,
    search,
    page,
    limit: 10,
  });

  res.render('admin/applications/index', {
    title: 'Application Review',
    breadcrumbs: [
      { label: 'Administration', href: '/admin/dashboard' },
      { label: 'Applications', href: null },
    ],
    statuses: APPLICATION_STATUS_LIST,
    ...result,
  });
});

const showApplication = asyncHandler(async (req, res) => {
  const [application, mentors] = await Promise.all([
    applicationService.getApplicationForUser(req.params.id, req.user),
    User.find({ role: ROLES.MENTOR, isActive: true }).select('name email').sort({ name: 1 }).lean(),
  ]);

  const allowedTransitions = ALLOWED_APPLICATION_TRANSITIONS[application.status] || [];

  res.render('admin/applications/show', {
    title: `Review: ${application.applicant ? application.applicant.name : 'Application'}`,
    breadcrumbs: [
      { label: 'Administration', href: '/admin/dashboard' },
      { label: 'Applications', href: '/admin/applications' },
      { label: 'Review', href: null },
    ],
    application,
    mentors,
    allowedTransitions,
  });
});

const updateStatus = asyncHandler(async (req, res) => {
  const validation = validationResult(req);
  if (!validation.isEmpty()) {
    req.flash('error', validation.array({ onlyFirstError: true })[0].msg);
    return res.redirect(`/admin/applications/${req.params.id}`);
  }

  try {
    const updated = await applicationService.updateApplicationStatus(
      req.params.id,
      {
        status: req.body.status,
        adminRemarks: req.body.adminRemarks,
      },
      req.user._id
    );
    req.flash('success', `Application status updated to ${updated.status}.`);
  } catch (err) {
    req.flash('error', err.message);
  }

  return res.redirect(`/admin/applications/${req.params.id}`);
});

const assignMentor = asyncHandler(async (req, res) => {
  const validation = validationResult(req);
  if (!validation.isEmpty()) {
    req.flash('error', validation.array({ onlyFirstError: true })[0].msg);
    return res.redirect(`/admin/applications/${req.params.id}`);
  }

  try {
    const updated = await applicationService.assignMentorToApplication(
      req.params.id,
      req.body.mentorId,
      req.user._id
    );
    req.flash(
      'success',
      `Mentor ${updated.assignedMentor ? updated.assignedMentor.name : ''} assigned successfully.`
    );
  } catch (err) {
    req.flash('error', err.message);
  }

  return res.redirect(`/admin/applications/${req.params.id}`);
});

module.exports = {
  listApplications,
  showApplication,
  updateStatus,
  assignMentor,
};
