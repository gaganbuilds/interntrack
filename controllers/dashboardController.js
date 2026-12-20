const authService = require('../services/authService');
const dashboardService = require('../services/dashboardService');
const asyncHandler = require('../utils/asyncHandler');
const { env } = require('../config/env');

const redirectToDashboard = (req, res) => {
  if (!req.user) {
    return res.redirect('/login');
  }
  return res.redirect(authService.getDashboardPathForRole(req.user.role));
};

const showInternDashboard = asyncHandler(async (req, res) => {
  const data = await dashboardService.getInternDashboardData(req.user);

  res.render('dashboard/intern', {
    title: 'Intern Dashboard',
    breadcrumbs: [
      { label: 'Portal', href: '/intern/dashboard' },
      { label: 'Dashboard', href: null },
    ],
    ...data,
  });
});

const showMentorDashboard = asyncHandler(async (req, res) => {
  const data = await dashboardService.getMentorDashboardData(req.user);

  res.render('dashboard/mentor', {
    title: 'Mentor Dashboard',
    breadcrumbs: [
      { label: 'Portal', href: '/mentor/dashboard' },
      { label: 'Dashboard', href: null },
    ],
    ...data,
  });
});

const showAdminDashboard = asyncHandler(async (_req, res) => {
  const data = await dashboardService.getAdminDashboardData();

  res.render('dashboard/admin', {
    title: 'Admin Dashboard',
    breadcrumbs: [
      { label: 'Administration', href: '/admin/dashboard' },
      { label: 'Dashboard', href: null },
    ],
    ...data,
  });
});

const showSettings = (_req, res) => {
  res.render('dashboard/settings', {
    title: 'Platform Settings',
    breadcrumbs: [
      { label: 'Administration', href: '/admin/dashboard' },
      { label: 'Settings', href: null },
    ],
    settingsSummary: {
      environment: env.nodeEnv,
      sessionMaxAgeHours: Math.round(env.sessionMaxAgeMs / (1000 * 60 * 60)),
      jwtAccessExpiresIn: env.jwtAccessExpiresIn,
      jwtRefreshExpiresIn: env.jwtRefreshExpiresIn,
      passwordResetMinutes: env.passwordResetExpiresMinutes,
      smtpConfigured: Boolean(env.smtp.host && env.smtp.user),
    },
  });
};

module.exports = {
  redirectToDashboard,
  showInternDashboard,
  showMentorDashboard,
  showAdminDashboard,
  showSettings,
};
