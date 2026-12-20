const notificationService = require('../services/notificationService');
const asyncHandler = require('../utils/asyncHandler');

const listNotifications = asyncHandler(async (req, res) => {
  const result = await notificationService.listUserNotifications(req.user._id, {
    page: req.query.page,
    limit: 15,
    filter: req.query.filter || '',
  });

  res.render('notifications/index', {
    title: 'Notifications',
    breadcrumbs: [
      { label: 'Dashboard', href: '/dashboard' },
      { label: 'Notifications', href: null },
    ],
    ...result,
  });
});

const markRead = asyncHandler(async (req, res) => {
  try {
    await notificationService.markAsRead(req.params.id, req.user._id);
  } catch (err) {
    req.flash('error', err.message);
  }
  return res.redirect('/notifications');
});

const markAllRead = asyncHandler(async (req, res) => {
  await notificationService.markAllAsRead(req.user._id);
  req.flash('success', 'All notifications marked as read.');
  return res.redirect('/notifications');
});

module.exports = {
  listNotifications,
  markRead,
  markAllRead,
};
