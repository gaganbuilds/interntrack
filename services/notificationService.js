const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const { NOTIFICATION_TYPES } = require('../config/constants');
const AppError = require('../utils/AppError');

async function createNotification({
  recipient,
  title,
  message,
  type = NOTIFICATION_TYPES.GENERAL,
  relatedEntityType = null,
  relatedEntityId = null,
  actionUrl = '/notifications',
  reminderKey = null,
}) {
  if (!recipient) return null;

  if (reminderKey) {
    const existing = await Notification.findOne({ reminderKey }).select('_id').lean();
    if (existing) return null;
  }

  return Notification.create({
    recipient,
    title: String(title).trim(),
    message: String(message).trim(),
    type,
    relatedEntityType,
    relatedEntityId,
    actionUrl,
    reminderKey,
  });
}

async function createBulkNotifications(items = []) {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }
  return Notification.insertMany(items);
}

async function getUnreadCount(userId) {
  return Notification.countDocuments({ recipient: userId, isRead: false });
}

async function getTopbarNotifications(userId, limit = 5) {
  const [unreadCount, items] = await Promise.all([
    Notification.countDocuments({ recipient: userId, isRead: false }),
    Notification.find({ recipient: userId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean(),
  ]);

  return { unreadCount, items };
}

async function listUserNotifications(userId, { page = 1, limit = 15, filter = '' } = {}) {
  const query = { recipient: userId };
  if (filter === 'unread') {
    query.isRead = false;
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 15, 1), 50);
  const requestedPage = Math.max(Number(page) || 1, 1);

  const [total, unreadCount] = await Promise.all([
    Notification.countDocuments(query),
    Notification.countDocuments({ recipient: userId, isRead: false }),
  ]);

  const totalPages = Math.max(Math.ceil(total / safeLimit), 1);
  const currentPage = Math.min(requestedPage, totalPages);
  const skip = (currentPage - 1) * safeLimit;

  const notifications = await Notification.find(query)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(safeLimit)
    .lean();

  return {
    notifications,
    unreadCount,
    pagination: {
      total,
      page: currentPage,
      limit: safeLimit,
      totalPages,
      hasPrev: currentPage > 1,
      hasNext: currentPage < totalPages,
    },
    filter,
  };
}

async function markAsRead(notificationId, userId) {
  if (!mongoose.Types.ObjectId.isValid(notificationId)) {
    throw new AppError('Invalid notification identifier.', 400, { code: 'INVALID_ID' });
  }

  const notification = await Notification.findById(notificationId);
  if (!notification) {
    throw new AppError('Notification not found.', 404, { code: 'NOT_FOUND' });
  }

  if (String(notification.recipient) !== String(userId)) {
    throw new AppError('You do not have permission to access this notification.', 403, {
      code: 'FORBIDDEN',
    });
  }

  if (!notification.isRead) {
    notification.isRead = true;
    notification.readAt = new Date();
    await notification.save();
  }

  return notification.toObject();
}

async function markAllAsRead(userId) {
  const result = await Notification.updateMany(
    { recipient: userId, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );
  return result.modifiedCount || 0;
}

module.exports = {
  createNotification,
  createBulkNotifications,
  getUnreadCount,
  getTopbarNotifications,
  listUserNotifications,
  markAsRead,
  markAllAsRead,
};
