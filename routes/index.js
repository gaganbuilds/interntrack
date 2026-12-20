const express = require('express');
const mongoose = require('mongoose');
const authRoutes = require('./authRoutes');
const apiAuthRoutes = require('./apiAuthRoutes');
const apiInternshipRoutes = require('./apiInternshipRoutes');
const apiApplicationRoutes = require('./apiApplicationRoutes');
const apiSprint4Routes = require('./apiSprint4Routes');
const dashboardRoutes = require('./dashboardRoutes');
const profileRoutes = require('./profileRoutes');
const adminUserRoutes = require('./adminUserRoutes');
const adminInternshipRoutes = require('./adminInternshipRoutes');
const internshipRoutes = require('./internshipRoutes');
const applicationRoutes = require('./applicationRoutes');
const adminApplicationRoutes = require('./adminApplicationRoutes');
const mentorRoutes = require('./mentorRoutes');
const taskRoutes = require('./taskRoutes');
const notificationRoutes = require('./notificationRoutes');
const certificateRoutes = require('./certificateRoutes');
const { createSessionMiddleware } = require('../config/session');
const { attachSessionUser } = require('../middleware/authMiddleware');
const { ensureCsrfToken } = require('../middleware/csrfMiddleware');
const flashMiddleware = require('../middleware/flashMiddleware');

function createRouter() {
  const router = express.Router();

  // API routes (stateless JWT + HttpOnly refresh cookie, no browser session/CSRF)
  router.get('/api/health', (_req, res) => {
    const dbConnected = mongoose.connection.readyState === 1;
    res.status(dbConnected ? 200 : 503).json({
      success: dbConnected,
      status: dbConnected ? 'ok' : 'degraded',
      database: dbConnected ? 'connected' : 'disconnected',
    });
  });
  router.use('/api/auth', apiAuthRoutes);
  router.use('/api/internships', apiInternshipRoutes);
  router.use('/api', apiApplicationRoutes);
  router.use('/api', apiSprint4Routes);

  // Browser routes (MongoDB-backed session + flash + CSRF protection)
  const sessionMiddleware = createSessionMiddleware();
  router.use(sessionMiddleware);
  router.use(flashMiddleware);
  router.use(ensureCsrfToken);
  router.use(attachSessionUser);

  router.use(authRoutes);
  router.use(dashboardRoutes);
  router.use(profileRoutes);
  router.use(adminUserRoutes);
  router.use(adminInternshipRoutes);
  router.use(internshipRoutes);
  router.use(applicationRoutes);
  router.use(adminApplicationRoutes);
  router.use(mentorRoutes);
  router.use(taskRoutes);
  router.use(notificationRoutes);
  router.use(certificateRoutes);

  return router;
}

module.exports = createRouter;
