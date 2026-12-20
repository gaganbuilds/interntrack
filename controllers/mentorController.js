const enrollmentService = require('../services/enrollmentService');
const asyncHandler = require('../utils/asyncHandler');

const listAssignedInterns = asyncHandler(async (req, res) => {
  const enrollments = await enrollmentService.getMentorAssignedInterns(req.user._id);

  res.render('mentor/interns/index', {
    title: 'Assigned Interns',
    breadcrumbs: [
      { label: 'Dashboard', href: '/mentor/dashboard' },
      { label: 'Assigned Interns', href: null },
    ],
    enrollments,
  });
});

const showAssignedIntern = asyncHandler(async (req, res) => {
  const enrollment = await enrollmentService.getMentorAssignedInternDetail(
    req.params.id,
    req.user._id
  );

  res.render('mentor/interns/show', {
    title: `Intern: ${enrollment.intern ? enrollment.intern.name : 'Details'}`,
    breadcrumbs: [
      { label: 'Dashboard', href: '/mentor/dashboard' },
      { label: 'Assigned Interns', href: '/mentor/interns' },
      { label: enrollment.intern ? enrollment.intern.name : 'Details', href: null },
    ],
    enrollment,
  });
});

module.exports = {
  listAssignedInterns,
  showAssignedIntern,
};
