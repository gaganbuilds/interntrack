const internshipService = require('../services/internshipService');
const Application = require('../models/Application');
const { WORK_MODES, STIPEND_TYPES } = require('../config/constants');
const asyncHandler = require('../utils/asyncHandler');

const browseInternships = asyncHandler(async (req, res) => {
  const { search, domain, workMode, stipendType, page } = req.query;
  const result = await internshipService.listPublicInternships({
    search,
    domain,
    workMode,
    stipendType,
    page,
    limit: 9,
  });

  res.render('internships/index', {
    title: 'Browse Internships',
    breadcrumbs: [
      { label: req.user ? 'Dashboard' : 'Home', href: req.user ? '/dashboard' : '/login' },
      { label: 'Internships', href: null },
    ],
    workModes: WORK_MODES,
    stipendTypes: STIPEND_TYPES,
    ...result,
  });
});

const showInternshipDetail = asyncHandler(async (req, res) => {
  const internship = await internshipService.getPublicInternshipBySlug(req.params.slug);

  let existingApplication = null;
  if (req.user) {
    existingApplication = await Application.findOne({
      applicant: req.user._id,
      internship: internship._id,
    })
      .select('_id status createdAt')
      .lean();
  }

  const deadlinePassed = new Date() > new Date(internship.applicationDeadline);
  const seatsAvailable = internship.availableSeats > 0;

  res.render('internships/show', {
    title: internship.title,
    breadcrumbs: [
      { label: req.user ? 'Dashboard' : 'Home', href: req.user ? '/dashboard' : '/login' },
      { label: 'Internships', href: '/internships' },
      { label: internship.title, href: null },
    ],
    internship,
    existingApplication,
    deadlinePassed,
    seatsAvailable,
  });
});

module.exports = {
  browseInternships,
  showInternshipDetail,
};
