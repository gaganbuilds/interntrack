const User = require('../models/User');
const Internship = require('../models/Internship');
const Application = require('../models/Application');
const InternshipEnrollment = require('../models/InternshipEnrollment');
const InternshipTask = require('../models/InternshipTask');
const TaskSubmission = require('../models/TaskSubmission');
const TaskEvaluation = require('../models/TaskEvaluation');
const Certificate = require('../models/Certificate');
const {
  ROLES,
  INTERNSHIP_STATUSES,
  APPLICATION_STATUSES,
  ENROLLMENT_STATUSES,
  TASK_STATUSES,
  SUBMISSION_STATUSES,
  CERTIFICATE_STATUSES,
} = require('../config/constants');
const enrollmentService = require('./enrollmentService');
const taskService = require('./taskService');

async function getAdminDashboardData() {
  const [
    userAggList,
    totalInternships,
    publishedInternships,
    closedInternships,
    totalApplications,
    pendingApplications,
    shortlistedApplicants,
    acceptedApplicants,
    activeEnrollments,
    totalTasks,
    publishedTasks,
    totalSubmissions,
    pendingReviews,
    approvedSubmissions,
    resubmissionRequests,
    evaluationsCompleted,
    certificatesIssued,
    recentUsers,
    recentActivity,
    recentApplications,
    recentInternships,
    recentSubmissions,
    recentEvaluations,
    recentCertificates,
  ] = await Promise.all([
    User.aggregate([
      {
        $group: {
          _id: null,
          totalUsers: { $sum: 1 },
          totalInterns: { $sum: { $cond: [{ $eq: ['$role', ROLES.INTERN] }, 1, 0] } },
          totalMentors: { $sum: { $cond: [{ $eq: ['$role', ROLES.MENTOR] }, 1, 0] } },
          totalAdmins: { $sum: { $cond: [{ $eq: ['$role', ROLES.ADMIN] }, 1, 0] } },
          activeUsers: { $sum: { $cond: [{ $eq: ['$isActive', true] }, 1, 0] } },
          inactiveUsers: { $sum: { $cond: [{ $eq: ['$isActive', false] }, 1, 0] } },
        },
      },
    ]),
    Internship.countDocuments({}),
    Internship.countDocuments({ status: INTERNSHIP_STATUSES.PUBLISHED }),
    Internship.countDocuments({ status: INTERNSHIP_STATUSES.CLOSED }),
    Application.countDocuments({}),
    Application.countDocuments({
      status: { $in: [APPLICATION_STATUSES.SUBMITTED, APPLICATION_STATUSES.UNDER_REVIEW] },
    }),
    Application.countDocuments({ status: APPLICATION_STATUSES.SHORTLISTED }),
    Application.countDocuments({ status: APPLICATION_STATUSES.ACCEPTED }),
    InternshipEnrollment.countDocuments({ enrollmentStatus: ENROLLMENT_STATUSES.ACTIVE }),
    InternshipTask.countDocuments({}),
    InternshipTask.countDocuments({ status: TASK_STATUSES.PUBLISHED }),
    TaskSubmission.countDocuments({}),
    TaskSubmission.countDocuments({
      status: { $in: [SUBMISSION_STATUSES.SUBMITTED, SUBMISSION_STATUSES.UNDER_REVIEW] },
    }),
    TaskSubmission.countDocuments({ status: SUBMISSION_STATUSES.APPROVED }),
    TaskSubmission.countDocuments({ status: SUBMISSION_STATUSES.RESUBMISSION_REQUIRED }),
    TaskEvaluation.countDocuments({}),
    Certificate.countDocuments({ status: CERTIFICATE_STATUSES.ISSUED }),
    User.find({})
      .select('name email role isActive createdAt profileImage')
      .sort({ createdAt: -1 })
      .limit(6)
      .lean(),
    User.find({})
      .select('name email role isActive createdAt updatedAt')
      .sort({ updatedAt: -1 })
      .limit(5)
      .lean(),
    Application.find({})
      .populate('applicant', 'name email')
      .populate('internship', 'title')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    Internship.find({})
      .select('title slug domain status totalSeats occupiedSeats applicationDeadline createdAt')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    TaskSubmission.find({})
      .populate('intern', 'name email')
      .populate('task', 'title')
      .sort({ submittedAt: -1 })
      .limit(5)
      .lean(),
    TaskEvaluation.find({})
      .populate('intern', 'name')
      .populate('task', 'title')
      .sort({ evaluatedAt: -1 })
      .limit(5)
      .lean(),
    Certificate.find({})
      .populate('intern', 'name')
      .populate('internship', 'title')
      .sort({ issueDate: -1 })
      .limit(5)
      .lean(),
  ]);

  const userAgg = userAggList[0] || {
    totalUsers: 0,
    totalInterns: 0,
    totalMentors: 0,
    totalAdmins: 0,
    activeUsers: 0,
    inactiveUsers: 0,
  };

  const stats = {
    totalUsers: userAgg.totalUsers,
    totalInterns: userAgg.totalInterns,
    totalMentors: userAgg.totalMentors,
    totalAdmins: userAgg.totalAdmins,
    activeUsers: userAgg.activeUsers,
    inactiveUsers: userAgg.inactiveUsers,
    totalInternships,
    publishedInternships,
    closedInternships,
    totalApplications,
    pendingApplications,
    shortlistedApplicants,
    acceptedApplicants,
    activeEnrollments,
    totalTasks,
    publishedTasks,
    totalSubmissions,
    pendingReviews,
    approvedSubmissions,
    resubmissionRequests,
    evaluationsCompleted,
    certificatesIssued,
  };

  return {
    stats,
    recentUsers,
    recentActivity,
    recentApplications,
    recentInternships,
    recentSubmissions,
    recentEvaluations,
    recentCertificates,
  };
}

function calculateProfileCompletion(user) {
  const checks = [
    { label: 'Full Name', completed: Boolean(user.name && user.name.trim()) },
    { label: 'Email Address', completed: Boolean(user.email && user.email.trim()) },
    { label: 'Phone Number', completed: Boolean(user.phone && user.phone.trim()) },
    { label: 'Profile Photo', completed: Boolean(user.profileImage) },
    { label: 'Active Account', completed: Boolean(user.isActive) },
  ];

  const completedCount = checks.filter((item) => item.completed).length;
  const percentage = Math.round((completedCount / checks.length) * 100);

  return {
    percentage,
    completedCount,
    totalCount: checks.length,
    checks,
  };
}

async function getInternDashboardData(user) {
  const [
    freshUser,
    totalApplications,
    pendingApplications,
    acceptedApplications,
    rejectedApplications,
    activeEnrollmentsCount,
    recentApplications,
    enrolledInternships,
    opportunities,
    assignedTasksList,
    internSubmissions,
    evaluationsCompletedCount,
    recentFeedback,
    issuedCertificatesCount,
  ] = await Promise.all([
    User.findById(user._id).lean(),
    Application.countDocuments({ applicant: user._id }),
    Application.countDocuments({
      applicant: user._id,
      status: {
        $in: [
          APPLICATION_STATUSES.SUBMITTED,
          APPLICATION_STATUSES.UNDER_REVIEW,
          APPLICATION_STATUSES.SHORTLISTED,
        ],
      },
    }),
    Application.countDocuments({ applicant: user._id, status: APPLICATION_STATUSES.ACCEPTED }),
    Application.countDocuments({ applicant: user._id, status: APPLICATION_STATUSES.REJECTED }),
    InternshipEnrollment.countDocuments({
      intern: user._id,
      enrollmentStatus: ENROLLMENT_STATUSES.ACTIVE,
    }),
    Application.find({ applicant: user._id })
      .populate('internship', 'title slug domain workMode duration')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    enrollmentService.getInternEnrolledInternships(user._id),
    Internship.find({ status: INTERNSHIP_STATUSES.PUBLISHED })
      .select('title slug domain workMode duration stipend stipendType totalSeats occupiedSeats applicationDeadline')
      .sort({ createdAt: -1 })
      .limit(4)
      .lean(),
    InternshipTask.find({
      assignedInterns: user._id,
      status: { $ne: TASK_STATUSES.DRAFT },
    })
      .populate('internship', 'title')
      .select('title dueDate priority status internship')
      .sort({ dueDate: 1 })
      .lean(),
    TaskSubmission.find({ intern: user._id })
      .populate('task', 'title')
      .sort({ lastUpdatedAt: -1 })
      .lean(),
    TaskEvaluation.countDocuments({ intern: user._id }),
    TaskEvaluation.find({ intern: user._id })
      .populate('task', 'title')
      .sort({ evaluatedAt: -1 })
      .limit(4)
      .lean(),
    Certificate.countDocuments({ intern: user._id, status: CERTIFICATE_STATUSES.ISSUED }),
  ]);

  const profile = freshUser || user;
  const completion = calculateProfileCompletion(profile);

  const submittedCount = internSubmissions.filter((s) =>
    [SUBMISSION_STATUSES.SUBMITTED, SUBMISSION_STATUSES.UNDER_REVIEW].includes(s.status)
  ).length;
  const approvedCount = internSubmissions.filter(
    (s) => s.status === SUBMISSION_STATUSES.APPROVED
  ).length;
  const resubmissionCount = internSubmissions.filter(
    (s) => s.status === SUBMISSION_STATUSES.RESUBMISSION_REQUIRED
  ).length;

  const submittedTaskIds = new Set(internSubmissions.map((s) => String(s.task._id || s.task)));
  const pendingTasksCount = assignedTasksList.filter(
    (t) => !submittedTaskIds.has(String(t._id))
  ).length;

  const now = new Date();
  const upcomingDeadlines = assignedTasksList
    .filter((t) => t.status === TASK_STATUSES.PUBLISHED && new Date(t.dueDate) >= now)
    .slice(0, 5);

  const currentEnrollment = enrolledInternships[0] || null;
  const assignedTasksWithStatus = assignedTasksList.map((t) => {
    const sub = internSubmissions.find((s) => String(s.task._id || s.task) === String(t._id)) || null;
    return { ...t, submission: sub };
  });

  return {
    profile,
    completion,
    stats: {
      totalApplications,
      pendingApplications,
      acceptedApplications,
      rejectedApplications,
      activeEnrollmentsCount,
      assignedTasks: assignedTasksList.length,
      pendingTasks: pendingTasksCount,
      submittedTasks: submittedCount,
      approvedTasks: approvedCount,
      resubmissionTasks: resubmissionCount,
      evaluationsCompleted: evaluationsCompletedCount,
      issuedCertificates: issuedCertificatesCount,
    },
    recentApplications,
    currentEnrollment,
    enrolledInternships,
    assignedTasks: assignedTasksWithStatus,
    upcomingDeadlines,
    recentFeedback,
    announcements: [],
    opportunities: opportunities.map((o) => ({
      ...o,
      availableSeats: Math.max(0, (o.totalSeats || 0) - (o.occupiedSeats || 0)),
    })),
  };
}

async function getMentorDashboardData(user) {
  const [freshUser, activeInternCount, assignedEnrollments, authorizedInternshipIds] =
    await Promise.all([
      User.findById(user._id).lean(),
      User.countDocuments({ role: ROLES.INTERN, isActive: true }),
      enrollmentService.getMentorAssignedInterns(user._id),
      taskService.getMentorAuthorizedInternshipIds(user._id),
    ]);

  const mentorTasks = await InternshipTask.find({
    $or: [
      { assignedMentor: user._id },
      { assignedBy: user._id },
      { internship: { $in: authorizedInternshipIds } },
    ],
  })
    .select('title dueDate priority status')
    .sort({ dueDate: 1 })
    .lean();

  const mentorTaskIds = mentorTasks.map((t) => t._id);

  const [pendingSubmissions, evaluationsCompleted, approvedSubmissions] = await Promise.all([
    mentorTaskIds.length
      ? TaskSubmission.find({
          task: { $in: mentorTaskIds },
          status: { $in: [SUBMISSION_STATUSES.SUBMITTED, SUBMISSION_STATUSES.UNDER_REVIEW] },
        })
          .populate('intern', 'name email')
          .populate('task', 'title')
          .sort({ submittedAt: -1 })
          .limit(5)
          .lean()
      : [],
    TaskEvaluation.countDocuments({ evaluator: user._id }),
    mentorTaskIds.length
      ? TaskSubmission.countDocuments({
          task: { $in: mentorTaskIds },
          status: SUBMISSION_STATUSES.APPROVED,
        })
      : 0,
  ]);

  const now = new Date();
  const upcomingDeadlines = mentorTasks
    .filter((t) => t.status === TASK_STATUSES.PUBLISHED && new Date(t.dueDate) >= now)
    .slice(0, 5);

  const profile = freshUser || user;

  return {
    profile,
    assignedInternsCount: assignedEnrollments.length,
    assignedEnrollments,
    activeInternCount,
    stats: {
      tasksCreated: mentorTasks.length,
      pendingReviews: pendingSubmissions.length,
      evaluationsCompleted,
      approvedSubmissions,
    },
    pendingSubmissions,
    upcomingDeadlines,
    recentActivity: pendingSubmissions,
    tasks: mentorTasks.slice(0, 5),
    submissions: pendingSubmissions,
  };
}

module.exports = {
  getAdminDashboardData,
  getInternDashboardData,
  getMentorDashboardData,
  calculateProfileCompletion,
};
