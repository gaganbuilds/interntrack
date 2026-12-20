const mongoose = require('mongoose');
const fs = require('fs');
const Application = require('../models/Application');
const Internship = require('../models/Internship');
const InternshipEnrollment = require('../models/InternshipEnrollment');
const User = require('../models/User');
const {
  ROLES,
  INTERNSHIP_STATUSES,
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LIST,
  ALLOWED_APPLICATION_TRANSITIONS,
  NOTIFICATION_TYPES,
} = require('../config/constants');
const AppError = require('../utils/AppError');
const { removePrivateResume } = require('../middleware/resumeUploadMiddleware');
const enrollmentService = require('./enrollmentService');
const notificationService = require('./notificationService');
const { parseSkills } = require('./internshipService');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function assertValidObjectId(id, message = 'Invalid identifier.') {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(message, 400, { code: 'INVALID_ID' });
  }
}

async function submitApplication({
  internshipId,
  applicantId,
  resumeFile,
  coverLetter = '',
  relevantSkills = '',
}) {
  if (!resumeFile) {
    throw new AppError('A valid resume file (PDF, DOC, or DOCX) is required.', 422, {
      code: 'RESUME_REQUIRED',
    });
  }

  const cleanup = () => removePrivateResume(resumeFile.path);

  try {
    assertValidObjectId(internshipId, 'Invalid internship identifier.');

    const [applicant, internship] = await Promise.all([
      User.findById(applicantId).select('isActive role').lean(),
      Internship.findById(internshipId).lean(),
    ]);

    if (!applicant || !applicant.isActive) {
      throw new AppError('Your account must be active to submit applications.', 403, {
        code: 'ACCOUNT_INACTIVE',
      });
    }

    if (!internship) {
      throw new AppError('Internship opportunity not found.', 404, { code: 'NOT_FOUND' });
    }

    if (internship.status !== INTERNSHIP_STATUSES.PUBLISHED) {
      throw new AppError('Applications are only accepted for published internships.', 400, {
        code: 'INTERNSHIP_NOT_PUBLISHED',
      });
    }

    if (new Date() > new Date(internship.applicationDeadline)) {
      throw new AppError('The application deadline for this internship has passed.', 400, {
        code: 'DEADLINE_PASSED',
      });
    }

    if ((internship.occupiedSeats || 0) >= internship.totalSeats) {
      throw new AppError('No seats are currently available for this internship.', 400, {
        code: 'NO_SEATS_AVAILABLE',
      });
    }

    const existing = await Application.findOne({
      applicant: applicantId,
      internship: internshipId,
    })
      .select('_id')
      .lean();

    if (existing) {
      throw new AppError('You have already applied to this internship.', 409, {
        code: 'DUPLICATE_APPLICATION',
      });
    }

    const application = await Application.create({
      applicant: applicantId,
      internship: internshipId,
      resume: resumeFile.path,
      resumeOriginalName: resumeFile.originalname || 'resume',
      resumeMimeType: resumeFile.mimetype || 'application/octet-stream',
      coverLetter: String(coverLetter || '').trim(),
      relevantSkills: parseSkills(relevantSkills),
      status: APPLICATION_STATUSES.SUBMITTED,
      statusHistory: [
        {
          fromStatus: null,
          toStatus: APPLICATION_STATUSES.SUBMITTED,
          changedBy: applicantId,
          remarks: 'Application submitted',
          changedAt: new Date(),
        },
      ],
    });

    return application.toObject();
  } catch (err) {
    cleanup();
    if (err && err.code === 11000) {
      throw new AppError('You have already applied to this internship.', 409, {
        code: 'DUPLICATE_APPLICATION',
      });
    }
    throw err;
  }
}

async function listInternApplications(applicantId, { status = '', page = 1, limit = 10 } = {}) {
  const query = { applicant: applicantId };
  if (status && APPLICATION_STATUS_LIST.includes(status)) {
    query.status = status;
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const requestedPage = Math.max(Number(page) || 1, 1);

  const total = await Application.countDocuments(query);
  const totalPages = Math.max(Math.ceil(total / safeLimit), 1);
  const currentPage = Math.min(requestedPage, totalPages);
  const skip = (currentPage - 1) * safeLimit;

  const applications = await Application.find(query)
    .populate('internship', 'title slug domain workMode duration stipend stipendType status applicationDeadline')
    .populate('assignedMentor', 'name email')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(safeLimit)
    .lean();

  return {
    applications,
    pagination: {
      total,
      page: currentPage,
      limit: safeLimit,
      totalPages,
      hasPrev: currentPage > 1,
      hasNext: currentPage < totalPages,
    },
    filters: {
      status: query.status || '',
    },
  };
}

async function getApplicationForUser(applicationId, user) {
  assertValidObjectId(applicationId, 'Invalid application identifier.');

  const application = await Application.findById(applicationId)
    .populate('applicant', 'name email phone profileImage')
    .populate('internship', 'title slug domain category workMode location duration stipend stipendType status applicationDeadline startDate endDate')
    .populate('reviewedBy', 'name email')
    .populate('assignedMentor', 'name email')
    .lean();

  if (!application) {
    throw new AppError('Application not found.', 404, { code: 'NOT_FOUND' });
  }

  const isAdmin = user.role === ROLES.ADMIN;
  const isOwner = String(application.applicant._id) === String(user._id);
  const isAssignedMentor =
    user.role === ROLES.MENTOR &&
    application.assignedMentor &&
    String(application.assignedMentor._id) === String(user._id);

  if (!isAdmin && !isOwner && !isAssignedMentor) {
    throw new AppError('You do not have permission to access this application.', 403, {
      code: 'FORBIDDEN',
    });
  }

  return application;
}

async function getAuthorizedResumeFile(applicationId, user) {
  const application = await getApplicationForUser(applicationId, user);

  if (!application.resume || !fs.existsSync(application.resume)) {
    throw new AppError('Resume file is unavailable.', 404, { code: 'RESUME_NOT_FOUND' });
  }

  return {
    filePath: application.resume,
    originalName: application.resumeOriginalName || 'resume.pdf',
    mimeType: application.resumeMimeType || 'application/octet-stream',
  };
}

async function withdrawApplication(applicationId, applicantId) {
  assertValidObjectId(applicationId, 'Invalid application identifier.');

  const existing = await Application.findById(applicationId).select('applicant status').lean();
  if (!existing) {
    throw new AppError('Application not found.', 404, { code: 'NOT_FOUND' });
  }

  if (String(existing.applicant) !== String(applicantId)) {
    throw new AppError('You can only withdraw your own applications.', 403, {
      code: 'FORBIDDEN',
    });
  }

  // Atomic conditional status transition prevents concurrent double-withdrawal seat release
  const previousDoc = await Application.findOneAndUpdate(
    {
      _id: applicationId,
      applicant: applicantId,
      status: { $nin: [APPLICATION_STATUSES.REJECTED, APPLICATION_STATUSES.WITHDRAWN] },
    },
    {
      $set: { status: APPLICATION_STATUSES.WITHDRAWN },
    },
    { new: false }
  );

  if (!previousDoc) {
    throw new AppError(
      `Applications with status ${existing.status} cannot be withdrawn.`,
      400,
      { code: 'WITHDRAW_NOT_ALLOWED' }
    );
  }

  if (previousDoc.status === APPLICATION_STATUSES.ACCEPTED) {
    await enrollmentService.releaseEnrollmentForApplication(previousDoc);
  }

  const updated = await Application.findByIdAndUpdate(
    applicationId,
    {
      $push: {
        statusHistory: {
          fromStatus: previousDoc.status,
          toStatus: APPLICATION_STATUSES.WITHDRAWN,
          changedBy: applicantId,
          remarks: 'Withdrawn by applicant',
          changedAt: new Date(),
        },
      },
    },
    { new: true }
  );

  return updated.toObject();
}

async function listAdminApplications({
  internshipId = '',
  status = '',
  search = '',
  page = 1,
  limit = 10,
} = {}) {
  const query = {};

  if (internshipId && mongoose.Types.ObjectId.isValid(internshipId)) {
    query.internship = internshipId;
  }

  if (status && APPLICATION_STATUS_LIST.includes(status)) {
    query.status = status;
  }

  const trimmedSearch = String(search || '').trim();
  if (trimmedSearch) {
    const pattern = new RegExp(escapeRegex(trimmedSearch), 'i');
    const matchingUsers = await User.find({
      $or: [{ name: pattern }, { email: pattern }],
    })
      .select('_id')
      .lean();
    query.applicant = { $in: matchingUsers.map((u) => u._id) };
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const requestedPage = Math.max(Number(page) || 1, 1);

  const [total, internships] = await Promise.all([
    Application.countDocuments(query),
    Internship.find({}).select('title status').sort({ createdAt: -1 }).lean(),
  ]);

  const totalPages = Math.max(Math.ceil(total / safeLimit), 1);
  const currentPage = Math.min(requestedPage, totalPages);
  const skip = (currentPage - 1) * safeLimit;

  const applications = await Application.find(query)
    .populate('applicant', 'name email phone profileImage')
    .populate('internship', 'title slug domain status totalSeats occupiedSeats')
    .populate('assignedMentor', 'name email')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(safeLimit)
    .lean();

  return {
    applications,
    internships,
    pagination: {
      total,
      page: currentPage,
      limit: safeLimit,
      totalPages,
      hasPrev: currentPage > 1,
      hasNext: currentPage < totalPages,
    },
    filters: {
      internshipId: query.internship ? String(query.internship) : '',
      status: query.status || '',
      search: trimmedSearch,
    },
  };
}

async function updateApplicationStatus(applicationId, { status: newStatus, adminRemarks = '' }, adminUserId) {
  assertValidObjectId(applicationId, 'Invalid application identifier.');

  if (!APPLICATION_STATUS_LIST.includes(newStatus)) {
    throw new AppError('Invalid application status.', 400, { code: 'INVALID_STATUS' });
  }

  const application = await Application.findById(applicationId);
  if (!application) {
    throw new AppError('Application not found.', 404, { code: 'NOT_FOUND' });
  }

  const currentStatus = application.status;
  const allowedNext = ALLOWED_APPLICATION_TRANSITIONS[currentStatus] || [];

  if (!allowedNext.includes(newStatus)) {
    throw new AppError(
      `Invalid status transition from ${currentStatus} to ${newStatus}.`,
      400,
      { code: 'INVALID_STATUS_TRANSITION' }
    );
  }

  if (newStatus === APPLICATION_STATUSES.ACCEPTED) {
    await enrollmentService.acceptAndEnroll(application, adminUserId, adminRemarks);
    return Application.findById(application._id)
      .populate('applicant', 'name email')
      .populate('internship', 'title slug')
      .populate('assignedMentor', 'name email')
      .lean();
  }

  if (currentStatus === APPLICATION_STATUSES.ACCEPTED) {
    await enrollmentService.releaseEnrollmentForApplication(application);
  }

  application.status = newStatus;
  application.reviewedBy = adminUserId;
  application.reviewedAt = new Date();
  if (adminRemarks !== undefined) {
    application.adminRemarks = String(adminRemarks).trim();
  }
  application.statusHistory.push({
    fromStatus: currentStatus,
    toStatus: newStatus,
    changedBy: adminUserId,
    remarks: application.adminRemarks,
    changedAt: new Date(),
  });

  await application.save();

  if (
    newStatus === APPLICATION_STATUSES.SHORTLISTED ||
    newStatus === APPLICATION_STATUSES.REJECTED
  ) {
    await notificationService.createNotification({
      recipient: application.applicant,
      title: `Application ${newStatus}`,
      message: application.adminRemarks
        ? `Your application status is now ${newStatus}. Remarks: ${application.adminRemarks}`
        : `Your application status has been updated to ${newStatus}.`,
      type: NOTIFICATION_TYPES.GENERAL,
      relatedEntityType: 'Application',
      relatedEntityId: application._id,
      actionUrl: `/intern/applications/${application._id}`,
    });
  }

  return Application.findById(application._id)
    .populate('applicant', 'name email')
    .populate('internship', 'title slug')
    .populate('assignedMentor', 'name email')
    .lean();
}

async function assignMentorToApplication(applicationId, mentorId, adminUserId) {
  assertValidObjectId(applicationId, 'Invalid application identifier.');
  assertValidObjectId(mentorId, 'Invalid mentor identifier.');

  const [application, mentor] = await Promise.all([
    Application.findById(applicationId),
    User.findById(mentorId).select('name email role isActive'),
  ]);

  if (!application) {
    throw new AppError('Application not found.', 404, { code: 'NOT_FOUND' });
  }

  if (application.status !== APPLICATION_STATUSES.ACCEPTED) {
    throw new AppError('Mentors can only be assigned to ACCEPTED applications.', 400, {
      code: 'APPLICATION_NOT_ACCEPTED',
    });
  }

  if (!mentor || mentor.role !== ROLES.MENTOR || !mentor.isActive) {
    throw new AppError('Selected user must be an active MENTOR account.', 400, {
      code: 'INVALID_MENTOR',
    });
  }

  application.assignedMentor = mentor._id;
  application.statusHistory.push({
    fromStatus: application.status,
    toStatus: application.status,
    changedBy: adminUserId,
    remarks: `Assigned mentor: ${mentor.name}`,
    changedAt: new Date(),
  });
  await application.save();

  await InternshipEnrollment.updateOne(
    { application: application._id },
    { $set: { mentor: mentor._id } }
  );

  return Application.findById(application._id)
    .populate('applicant', 'name email')
    .populate('internship', 'title slug')
    .populate('assignedMentor', 'name email')
    .lean();
}

module.exports = {
  submitApplication,
  listInternApplications,
  getApplicationForUser,
  getAuthorizedResumeFile,
  withdrawApplication,
  listAdminApplications,
  updateApplicationStatus,
  assignMentorToApplication,
};
