const { validationResult } = require('express-validator');
const profileService = require('../services/profileService');
const authService = require('../services/authService');
const { removeUploadedFile } = require('../middleware/uploadMiddleware');
const asyncHandler = require('../utils/asyncHandler');

function extractErrors(req) {
  const result = validationResult(req);
  const errors = result.isEmpty()
    ? []
    : result.array({ onlyFirstError: true }).map((item) => item.msg);
  if (req.fileValidationError) {
    errors.unshift(req.fileValidationError);
  }
  return errors;
}

const showProfile = asyncHandler(async (req, res) => {
  const profile = await profileService.getProfileById(req.user._id);
  const dashboardHref = authService.getDashboardPathForRole(req.user.role);

  res.render('profile/view', {
    title: 'My Profile',
    breadcrumbs: [
      { label: 'Dashboard', href: dashboardHref },
      { label: 'My Profile', href: null },
    ],
    profile,
    errors: [],
  });
});

const showEditProfile = asyncHandler(async (req, res) => {
  const profile = await profileService.getProfileById(req.user._id);
  const dashboardHref = authService.getDashboardPathForRole(req.user.role);

  res.render('profile/edit', {
    title: 'Edit Profile',
    breadcrumbs: [
      { label: 'Dashboard', href: dashboardHref },
      { label: 'My Profile', href: '/profile' },
      { label: 'Edit', href: null },
    ],
    profile,
    formData: {
      name: profile.name,
      phone: profile.phone,
    },
    errors: [],
  });
});

const updateProfile = asyncHandler(async (req, res) => {
  const uploadedPublicPath = req.file ? `/uploads/profiles/${req.file.filename}` : null;
  const errors = extractErrors(req);

  if (errors.length > 0) {
    if (uploadedPublicPath) {
      removeUploadedFile(uploadedPublicPath);
    }
    const profile = await profileService.getProfileById(req.user._id);
    const dashboardHref = authService.getDashboardPathForRole(req.user.role);

    return res.status(422).render('profile/edit', {
      title: 'Edit Profile',
      breadcrumbs: [
        { label: 'Dashboard', href: dashboardHref },
        { label: 'My Profile', href: '/profile' },
        { label: 'Edit', href: null },
      ],
      profile,
      formData: {
        name: req.body.name || '',
        phone: req.body.phone || '',
      },
      errors,
    });
  }

  try {
    await profileService.updateProfile(req.user._id, {
      name: req.body.name,
      phone: req.body.phone,
      newProfileImagePath: uploadedPublicPath,
    });

    req.flash('success', 'Your profile has been updated.');
    return res.redirect('/profile');
  } catch (err) {
    if (uploadedPublicPath) {
      removeUploadedFile(uploadedPublicPath);
    }
    req.flash('error', err.message || 'Could not update profile.');
    return res.redirect('/profile/edit');
  }
});

const changePassword = asyncHandler(async (req, res) => {
  const errors = extractErrors(req);

  if (errors.length > 0) {
    const profile = await profileService.getProfileById(req.user._id);
    const dashboardHref = authService.getDashboardPathForRole(req.user.role);

    return res.status(422).render('profile/view', {
      title: 'My Profile',
      breadcrumbs: [
        { label: 'Dashboard', href: dashboardHref },
        { label: 'My Profile', href: null },
      ],
      profile,
      errors,
    });
  }

  try {
    await profileService.changePassword(req.user._id, {
      currentPassword: req.body.currentPassword,
      newPassword: req.body.newPassword,
      currentSessionId: req.sessionID,
    });

    req.flash('success', 'Password changed successfully. All other active sessions have been signed out.');
    return res.redirect('/profile');
  } catch (err) {
    const profile = await profileService.getProfileById(req.user._id);
    const dashboardHref = authService.getDashboardPathForRole(req.user.role);

    return res.status(err.statusCode || 400).render('profile/view', {
      title: 'My Profile',
      breadcrumbs: [
        { label: 'Dashboard', href: dashboardHref },
        { label: 'My Profile', href: null },
      ],
      profile,
      errors: [err.message],
    });
  }
});

module.exports = {
  showProfile,
  showEditProfile,
  updateProfile,
  changePassword,
};
