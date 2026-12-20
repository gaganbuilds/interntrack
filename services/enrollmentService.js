const mongoose = require('mongoose');
const Internship = require('../models/Internship');
const InternshipEnrollment = require('../models/InternshipEnrollment');
const InternshipTask = require('../models/InternshipTask');
const TaskSubmission = require('../models/TaskSubmission');
const {
  APPLICATION_STATUSES,
  ENROLLMENT_STATUSES,
  TASK_STATUSES,
  SUBMISSION_STATUSES,
  NOTIFICATION_TYPES,
} = require('../config/constants');
const AppError = require('../utils/AppError');
const notificationService = require('./notificationService');

/**
 * Atomically reserves a seat on the internship and creates the enrollment record.
 * Uses conditional atomic updates + compensation rollback so concurrency is safe
 * on both standalone MongoDB and replica-set deployments.
 */
async function acceptAndEnroll(application, adminUserId, adminRemarks = '') {
  const existingEnrollment = await InternshipEnrollment.findOne({
    intern: application.applicant,
    internship: application.internship,
  });

  if (existingEnrollment) {
    throw new AppError('An enrollment already exists for this intern and internship.', 409, {
      code: 'DUPLICATE_ENROLLMENT',
    });
  }

  // Atomic conditional seat reservation: succeeds only if occupiedSeats < totalSeats
  const reservedInternship = await Internship.findOneAndUpdate(
    {
      _id: application.internship,
      $expr: { $lt: ['$occupiedSeats', '$totalSeats'] },
    },
    { $inc: { occupiedSeats: 1 } },
    { new: true }
  );

  if (!reservedInternship) {
    throw new AppError('No seats available for this internship.', 409, {
      code: 'NO_SEATS_AVAILABLE',
    });
  }

  let enrollment;
  try {
    enrollment = await InternshipEnrollment.create({
      intern: application.applicant,
      internship: application.internship,
      application: application._id,
      mentor: application.assignedMentor || reservedInternship.assignedMentor || null,
      enrollmentStatus: ENROLLMENT_STATUSES.ACTIVE,
      enrollmentDate: new Date(),
      startDate: reservedInternship.startDate,
      endDate: reservedInternship.endDate,
    });
  } catch (err) {
    // Compensate: release the reserved seat if enrollment creation fails
    await Internship.updateOne(
      { _id: application.internship, occupiedSeats: { $gt: 0 } },
      { $inc: { occupiedSeats: -1 } }
    );
    if (err && err.code === 11000) {
      throw new AppError('Duplicate enrollment prevented.', 409, {
        code: 'DUPLICATE_ENROLLMENT',
      });
    }
    throw err;
  }

  try {
    const previousStatus = application.status;
    application.status = APPLICATION_STATUSES.ACCEPTED;
    application.reviewedBy = adminUserId;
    application.reviewedAt = new Date();
    if (adminRemarks !== undefined) {
      application.adminRemarks = String(adminRemarks).trim();
    }
    if (!application.assignedMentor && enrollment.mentor) {
      application.assignedMentor = enrollment.mentor;
    }
    application.statusHistory.push({
      fromStatus: previousStatus,
      toStatus: APPLICATION_STATUSES.ACCEPTED,
      changedBy: adminUserId,
      remarks: application.adminRemarks,
      changedAt: new Date(),
    });
    await application.save();
  } catch (err) {
    // Compensate both enrollment and seat count if saving application fails
    await InternshipEnrollment.deleteOne({ _id: enrollment._id });
    await Internship.updateOne(
      { _id: application.internship, occupiedSeats: { $gt: 0 } },
      { $inc: { occupiedSeats: -1 } }
    );
    throw err;
  }

  await notificationService.createNotification({
    recipient: application.applicant,
    title: `Application Accepted: ${reservedInternship.title}`,
    message: `Congratulations! You are now enrolled in "${reservedInternship.title}".`,
    type: NOTIFICATION_TYPES.GENERAL,
    relatedEntityType: 'InternshipEnrollment',
    relatedEntityId: enrollment._id,
    actionUrl: `/intern/internships/${enrollment._id}`,
  });

  return enrollment.toObject();
}

async function releaseEnrollmentForApplication(application) {
  const enrollment = await InternshipEnrollment.findOneAndUpdate(
    {
      application: application._id,
      enrollmentStatus: ENROLLMENT_STATUSES.ACTIVE,
    },
    {
      $set: { enrollmentStatus: ENROLLMENT_STATUSES.TERMINATED },
    },
    { new: true }
  );

  if (enrollment) {
    await Internship.updateOne(
      { _id: application.internship, occupiedSeats: { $gt: 0 } },
      { $inc: { occupiedSeats: -1 } }
    );
  }

  return Boolean(enrollment);
}

async function reconcileInternshipSeats(internshipId) {
  const [internship, activeEnrollments] = await Promise.all([
    Internship.findById(internshipId).select('title totalSeats occupiedSeats').lean(),
    InternshipEnrollment.countDocuments({
      internship: internshipId,
      enrollmentStatus: ENROLLMENT_STATUSES.ACTIVE,
    }),
  ]);

  if (!internship) {
    throw new AppError('Internship not found.', 404, { code: 'NOT_FOUND' });
  }

  return {
    internshipId: String(internship._id),
    title: internship.title,
    totalSeats: internship.totalSeats,
    recordedOccupiedSeats: internship.occupiedSeats || 0,
    actualActiveEnrollments: activeEnrollments,
    discrepancy: (internship.occupiedSeats || 0) - activeEnrollments,
  };
}

async function getMentorAssignedInterns(mentorId) {
  return InternshipEnrollment.find({
    mentor: mentorId,
    enrollmentStatus: ENROLLMENT_STATUSES.ACTIVE,
  })
    .populate('intern', 'name email phone profileImage isActive createdAt')
    .populate('internship', 'title slug domain workMode duration startDate endDate status')
    .populate('application', 'status relevantSkills createdAt')
    .sort({ enrollmentDate: -1 })
    .lean();
}

async function getMentorAssignedInternDetail(enrollmentId, mentorId) {
  const enrollment = await InternshipEnrollment.findOne({
    _id: enrollmentId,
    mentor: mentorId,
  })
    .populate('intern', 'name email phone profileImage isActive createdAt')
    .populate('internship', 'title slug domain category workMode location duration startDate endDate status')
    .populate('application', 'coverLetter relevantSkills status adminRemarks createdAt')
    .lean();

  if (!enrollment) {
    throw new AppError('Assigned intern record not found.', 404, { code: 'NOT_FOUND' });
  }

  return enrollment;
}

async function getInternEnrolledInternships(internId) {
  const enrollments = await InternshipEnrollment.find({
    intern: internId,
    enrollmentStatus: { $in: [ENROLLMENT_STATUSES.ACTIVE, ENROLLMENT_STATUSES.COMPLETED] },
  })
    .populate(
      'internship',
      'title slug shortDescription description domain duration workMode location startDate endDate status'
    )
    .populate('mentor', 'name email')
    .sort({ enrollmentDate: -1 })
    .lean();

  if (enrollments.length === 0) {
    return [];
  }

  const internshipIds = enrollments
    .map((e) => e.internship && e.internship._id)
    .filter(Boolean);

  const tasks = await InternshipTask.find({
    internship: { $in: internshipIds },
    assignedInterns: internId,
    status: { $ne: TASK_STATUSES.DRAFT },
  })
    .select('title internship dueDate priority status')
    .sort({ dueDate: 1 })
    .lean();

  const taskIds = tasks.map((t) => t._id);
  const submissions = taskIds.length
    ? await TaskSubmission.find({ task: { $in: taskIds }, intern: internId })
        .select('task status version')
        .lean()
    : [];

  const subByTask = new Map(submissions.map((s) => [String(s.task), s]));

  return enrollments.map((en) => {
    const intId = en.internship ? String(en.internship._id) : null;
    const enTasks = tasks
      .filter((t) => String(t.internship) === intId)
      .map((t) => ({
        ...t,
        submission: subByTask.get(String(t._id)) || null,
      }));
    const approvedCount = enTasks.filter(
      (t) => t.submission && t.submission.status === SUBMISSION_STATUSES.APPROVED
    ).length;

    return {
      ...en,
      tasks: enTasks,
      progress: {
        totalTasks: enTasks.length,
        approvedTasks: approvedCount,
        percentage: enTasks.length > 0 ? Math.round((approvedCount / enTasks.length) * 100) : 0,
      },
    };
  });
}

async function getInternEnrolledInternshipDetail(enrollmentId, internId) {
  if (!mongoose.Types.ObjectId.isValid(enrollmentId)) {
    throw new AppError('Invalid enrollment identifier.', 400, { code: 'INVALID_ID' });
  }

  const enrollment = await InternshipEnrollment.findById(enrollmentId)
    .populate(
      'internship',
      'title slug shortDescription description domain category eligibility duration workMode location startDate endDate status requiredSkills'
    )
    .populate('mentor', 'name email phone')
    .populate('application', 'status createdAt')
    .lean();

  if (!enrollment) {
    throw new AppError('Enrollment not found.', 404, { code: 'NOT_FOUND' });
  }

  if (String(enrollment.intern) !== String(internId)) {
    throw new AppError('You do not have permission to access this enrollment.', 403, {
      code: 'FORBIDDEN',
    });
  }

  const tasks = enrollment.internship
    ? await InternshipTask.find({
        internship: enrollment.internship._id,
        assignedInterns: internId,
        status: { $ne: TASK_STATUSES.DRAFT },
      })
        .select('title description dueDate priority status')
        .sort({ dueDate: 1 })
        .lean()
    : [];

  const taskIds = tasks.map((t) => t._id);
  const submissions = taskIds.length
    ? await TaskSubmission.find({ task: { $in: taskIds }, intern: internId })
        .select('task status version lastUpdatedAt')
        .lean()
    : [];
  const subByTask = new Map(submissions.map((s) => [String(s.task), s]));

  const enrichedTasks = tasks.map((t) => ({
    ...t,
    submission: subByTask.get(String(t._id)) || null,
  }));
  const approvedCount = enrichedTasks.filter(
    (t) => t.submission && t.submission.status === SUBMISSION_STATUSES.APPROVED
  ).length;

  return {
    enrollment,
    tasks: enrichedTasks,
    progress: {
      totalTasks: enrichedTasks.length,
      approvedTasks: approvedCount,
      percentage:
        enrichedTasks.length > 0 ? Math.round((approvedCount / enrichedTasks.length) * 100) : 0,
    },
  };
}

module.exports = {
  acceptAndEnroll,
  releaseEnrollmentForApplication,
  reconcileInternshipSeats,
  getMentorAssignedInterns,
  getMentorAssignedInternDetail,
  getInternEnrolledInternships,
  getInternEnrolledInternshipDetail,
};
