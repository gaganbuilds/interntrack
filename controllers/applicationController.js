const { validationResult } = require('express-validator');
const applicationService = require('../services/applicationService');
const enrollmentService = require('../services/enrollmentService');
const Internship = require('../models/Internship');
const { APPLICATION_STATUS_LIST } = require('../config/constants');
const { removePrivateResume } = require('../middleware/resumeUploadMiddleware');
const asyncHandler = require('../utils/asyncHandler');

const submitApplication = asyncHandler(async (req, res) => {
  const validation = validationResult(req);
  const errors = validation.isEmpty()
    ? []
    : validation.array({ onlyFirstError: true }).map((e) => e.msg);

  if (req.fileValidationError) {
    errors.unshift(req.fileValidationError);
  }

  const internship = await Internship.findById(req.params.id).select('slug').lean();
  const fallbackRedirect = internship ? `/internships/${internship.slug}` : '/internships';

  if (errors.length > 0) {
    if (req.file) {
      removePrivateResume(req.file.path);
    }
    req.flash('error', errors[0]);
    return res.redirect(fallbackRedirect);
  }

  try {
    const application = await applicationService.submitApplication({
      internshipId: req.params.id,
      applicantId: req.user._id,
      resumeFile: req.file,
      coverLetter: req.body.coverLetter,
      relevantSkills: req.body.relevantSkills,
    });

    req.flash('success', 'Your application has been submitted successfully.');
    return res.redirect(`/intern/applications/${application._id}`);
  } catch (err) {
    req.flash('error', err.message);
    return res.redirect(fallbackRedirect);
  }
});

const listMyApplications = asyncHandler(async (req, res) => {
  const { status, page } = req.query;
  const result = await applicationService.listInternApplications(req.user._id, {
    status,
    page,
    limit: 10,
  });

  res.render('applications/index', {
    title: 'My Applications',
    breadcrumbs: [
      { label: 'Dashboard', href: '/intern/dashboard' },
      { label: 'My Applications', href: null },
    ],
    statuses: APPLICATION_STATUS_LIST,
    ...result,
  });
});

const showMyApplication = asyncHandler(async (req, res) => {
  const application = await applicationService.getApplicationForUser(req.params.id, req.user);

  res.render('applications/show', {
    title: `Application: ${application.internship ? application.internship.title : 'Details'}`,
    breadcrumbs: [
      { label: 'Dashboard', href: '/intern/dashboard' },
      { label: 'My Applications', href: '/intern/applications' },
      { label: 'Application Details', href: null },
    ],
    application,
  });
});

const withdrawApplication = asyncHandler(async (req, res) => {
  try {
    await applicationService.withdrawApplication(req.params.id, req.user._id);
    req.flash('success', 'Your application has been withdrawn.');
  } catch (err) {
    req.flash('error', err.message);
  }

  return res.redirect(`/intern/applications/${req.params.id}`);
});

const downloadResume = asyncHandler(async (req, res) => {
  const { filePath, originalName } = await applicationService.getAuthorizedResumeFile(
    req.params.id,
    req.user
  );

  return res.download(filePath, originalName);
});

const listEnrolledInternships = asyncHandler(async (req, res) => {
  const enrollments = await enrollmentService.getInternEnrolledInternships(req.user._id);

  res.render('intern/internships/index', {
    title: 'My Internships',
    breadcrumbs: [
      { label: 'Dashboard', href: '/intern/dashboard' },
      { label: 'My Internships', href: null },
    ],
    enrollments,
  });
});

const showEnrolledInternship = asyncHandler(async (req, res) => {
  const { enrollment, tasks, progress } = await enrollmentService.getInternEnrolledInternshipDetail(
    req.params.id,
    req.user._id
  );

  res.render('intern/internships/show', {
    title: enrollment.internship ? enrollment.internship.title : 'Enrolled Internship',
    breadcrumbs: [
      { label: 'Dashboard', href: '/intern/dashboard' },
      { label: 'My Internships', href: '/intern/internships' },
      { label: enrollment.internship ? enrollment.internship.title : 'Details', href: null },
    ],
    enrollment,
    tasks,
    progress,
  });
});

module.exports = {
  submitApplication,
  listMyApplications,
  showMyApplication,
  withdrawApplication,
  downloadResume,
  listEnrolledInternships,
  showEnrolledInternship,
};
