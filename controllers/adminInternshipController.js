const { validationResult } = require('express-validator');
const internshipService = require('../services/internshipService');
const User = require('../models/User');
const {
  ROLES,
  WORK_MODES,
  STIPEND_TYPES,
  INTERNSHIP_STATUS_LIST,
} = require('../config/constants');
const asyncHandler = require('../utils/asyncHandler');

async function getActiveMentors() {
  return User.find({ role: ROLES.MENTOR, isActive: true })
    .select('name email')
    .sort({ name: 1 })
    .lean();
}

const listInternships = asyncHandler(async (req, res) => {
  const { search, status, domain, workMode, page } = req.query;
  const result = await internshipService.listAdminInternships({
    search,
    status,
    domain,
    workMode,
    page,
    limit: 10,
  });

  res.render('admin/internships/index', {
    title: 'Internship Management',
    breadcrumbs: [
      { label: 'Administration', href: '/admin/dashboard' },
      { label: 'Internships', href: null },
    ],
    statuses: INTERNSHIP_STATUS_LIST,
    workModes: WORK_MODES,
    ...result,
  });
});

const showCreateForm = asyncHandler(async (_req, res) => {
  const mentors = await getActiveMentors();

  res.render('admin/internships/form', {
    title: 'Create Internship',
    breadcrumbs: [
      { label: 'Administration', href: '/admin/dashboard' },
      { label: 'Internships', href: '/admin/internships' },
      { label: 'Create', href: null },
    ],
    mode: 'create',
    actionUrl: '/admin/internships',
    mentors,
    workModes: WORK_MODES,
    stipendTypes: STIPEND_TYPES,
    internship: {},
    formData: {},
    errors: [],
  });
});

const createInternship = asyncHandler(async (req, res) => {
  const validation = validationResult(req);
  const mentors = await getActiveMentors();

  if (!validation.isEmpty()) {
    return res.status(422).render('admin/internships/form', {
      title: 'Create Internship',
      breadcrumbs: [
        { label: 'Administration', href: '/admin/dashboard' },
        { label: 'Internships', href: '/admin/internships' },
        { label: 'Create', href: null },
      ],
      mode: 'create',
      actionUrl: '/admin/internships',
      mentors,
      workModes: WORK_MODES,
      stipendTypes: STIPEND_TYPES,
      internship: {},
      formData: req.body,
      errors: validation.array({ onlyFirstError: true }).map((e) => e.msg),
    });
  }

  try {
    const created = await internshipService.createInternship(req.body, req.user._id);
    req.flash('success', `Internship "${created.title}" created as DRAFT.`);
    return res.redirect(`/admin/internships/${created._id}`);
  } catch (err) {
    return res.status(err.statusCode || 400).render('admin/internships/form', {
      title: 'Create Internship',
      breadcrumbs: [
        { label: 'Administration', href: '/admin/dashboard' },
        { label: 'Internships', href: '/admin/internships' },
        { label: 'Create', href: null },
      ],
      mode: 'create',
      actionUrl: '/admin/internships',
      mentors,
      workModes: WORK_MODES,
      stipendTypes: STIPEND_TYPES,
      internship: {},
      formData: req.body,
      errors: [err.message],
    });
  }
});

const showInternship = asyncHandler(async (req, res) => {
  const { internship, enrollments } = await internshipService.getAdminInternshipById(req.params.id);

  res.render('admin/internships/show', {
    title: internship.title,
    breadcrumbs: [
      { label: 'Administration', href: '/admin/dashboard' },
      { label: 'Internships', href: '/admin/internships' },
      { label: internship.title, href: null },
    ],
    internship,
    enrollments,
  });
});

const showEditForm = asyncHandler(async (req, res) => {
  const [{ internship }, mentors] = await Promise.all([
    internshipService.getAdminInternshipById(req.params.id),
    getActiveMentors(),
  ]);

  res.render('admin/internships/form', {
    title: `Edit: ${internship.title}`,
    breadcrumbs: [
      { label: 'Administration', href: '/admin/dashboard' },
      { label: 'Internships', href: '/admin/internships' },
      { label: internship.title, href: `/admin/internships/${internship._id}` },
      { label: 'Edit', href: null },
    ],
    mode: 'edit',
    actionUrl: `/admin/internships/${internship._id}/update`,
    mentors,
    workModes: WORK_MODES,
    stipendTypes: STIPEND_TYPES,
    internship,
    formData: {
      ...internship,
      requiredSkills: Array.isArray(internship.requiredSkills)
        ? internship.requiredSkills.join(', ')
        : '',
      assignedMentor: internship.assignedMentor ? String(internship.assignedMentor._id) : '',
      applicationDeadline: internship.applicationDeadline
        ? new Date(internship.applicationDeadline).toISOString().slice(0, 10)
        : '',
      startDate: internship.startDate
        ? new Date(internship.startDate).toISOString().slice(0, 10)
        : '',
      endDate: internship.endDate
        ? new Date(internship.endDate).toISOString().slice(0, 10)
        : '',
    },
    errors: [],
  });
});

const updateInternship = asyncHandler(async (req, res) => {
  const validation = validationResult(req);
  const mentors = await getActiveMentors();

  if (!validation.isEmpty()) {
    return res.status(422).render('admin/internships/form', {
      title: 'Edit Internship',
      breadcrumbs: [
        { label: 'Administration', href: '/admin/dashboard' },
        { label: 'Internships', href: '/admin/internships' },
        { label: 'Edit', href: null },
      ],
      mode: 'edit',
      actionUrl: `/admin/internships/${req.params.id}/update`,
      mentors,
      workModes: WORK_MODES,
      stipendTypes: STIPEND_TYPES,
      internship: { _id: req.params.id },
      formData: req.body,
      errors: validation.array({ onlyFirstError: true }).map((e) => e.msg),
    });
  }

  try {
    const updated = await internshipService.updateInternship(req.params.id, req.body);
    req.flash('success', `Internship "${updated.title}" updated.`);
    return res.redirect(`/admin/internships/${updated._id}`);
  } catch (err) {
    return res.status(err.statusCode || 400).render('admin/internships/form', {
      title: 'Edit Internship',
      breadcrumbs: [
        { label: 'Administration', href: '/admin/dashboard' },
        { label: 'Internships', href: '/admin/internships' },
        { label: 'Edit', href: null },
      ],
      mode: 'edit',
      actionUrl: `/admin/internships/${req.params.id}/update`,
      mentors,
      workModes: WORK_MODES,
      stipendTypes: STIPEND_TYPES,
      internship: { _id: req.params.id },
      formData: req.body,
      errors: [err.message],
    });
  }
});

const deleteInternship = asyncHandler(async (req, res) => {
  try {
    await internshipService.deleteInternship(req.params.id);
    req.flash('success', 'Draft internship deleted.');
    return res.redirect('/admin/internships');
  } catch (err) {
    req.flash('error', err.message);
    return res.redirect(`/admin/internships/${req.params.id}`);
  }
});

const publishInternship = asyncHandler(async (req, res) => {
  try {
    const updated = await internshipService.publishInternship(req.params.id);
    req.flash('success', `"${updated.title}" is now PUBLISHED.`);
  } catch (err) {
    req.flash('error', err.message);
  }
  return res.redirect(`/admin/internships/${req.params.id}`);
});

const closeInternship = asyncHandler(async (req, res) => {
  try {
    const updated = await internshipService.closeInternship(req.params.id);
    req.flash('success', `"${updated.title}" applications are now CLOSED.`);
  } catch (err) {
    req.flash('error', err.message);
  }
  return res.redirect(`/admin/internships/${req.params.id}`);
});

const completeInternship = asyncHandler(async (req, res) => {
  try {
    const updated = await internshipService.completeInternship(req.params.id);
    req.flash('success', `"${updated.title}" marked as COMPLETED.`);
  } catch (err) {
    req.flash('error', err.message);
  }
  return res.redirect(`/admin/internships/${req.params.id}`);
});

module.exports = {
  listInternships,
  showCreateForm,
  createInternship,
  showInternship,
  showEditForm,
  updateInternship,
  deleteInternship,
  publishInternship,
  closeInternship,
  completeInternship,
};
