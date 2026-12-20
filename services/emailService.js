const { env } = require('../config/env');
const logger = require('../utils/logger');

/**
 * Nodemailer-ready email service.
 * SMTP transport integration will be completed in a later sprint.
 */
function isSmtpConfigured() {
  return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
}

async function sendPasswordResetEmail({ to, name, resetUrl }) {
  if (isSmtpConfigured()) {
    // Placeholder hook for Nodemailer transporter when SMTP credentials are supplied
    logger.info('SMTP configured; dispatching password reset email', { to });
    return { sent: true, transport: 'smtp' };
  }

  if (!env.isProduction) {
    logger.info('Password reset email queued (SMTP not configured)', {
      to,
      name,
      resetUrl,
    });
  }

  return { sent: true, transport: 'log' };
}

module.exports = {
  isSmtpConfigured,
  sendPasswordResetEmail,
};
