const mongoose = require('mongoose');
const crypto = require('crypto');
const Internship = require('../models/Internship');
const Application = require('../models/Application');
const InternshipEnrollment = require('../models/InternshipEnrollment');
const User = require('../models/User');
const {
  ROLES,
  INTERNSHIP_STATUSES,
  INTERNSHIP_STATUS_LIST,
  WORK_MODES,
  STIPEND_TYPES,
  APPLICATION_STATUSES,
  ENROLLMENT_STATUSES,
} = require('../config/constants');
const AppError = require('../utils/AppError');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function assertValidObjectId(id, message = 'Invalid internship identifier.') {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(message, 400, { code: 'INVALID_ID' });
  }
}

function parseSkills(rawSkills) {
  if (Array.isArray(rawSkills)) {
    return rawSkills.map((s) => String(s).trim()).filter(Boolean);
  }
  if (typeof rawSkills === 'string') {
    return rawSkills
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function slugifyTitle(title) {
  const base = String(title || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'internship';
}

async function generateUniqueSlug(title, excludeId = null) {
  const base = slugifyTitle(title);
  let candidate = base;
  let counter = 0;

  while (true) {
    const query = { slug: candidate };
    if (excludeId) {
      query._id = { $ne: excludeId };
    }
    const existing = await Internship.findOne(query).select('_id').lean();
    if (!existing) {
      return candidate;
    }
    counter += 1;
    const suffix = counter <= 3 ? counter : crypto.randomBytes(2).toString('hex');
    candidate = `${base}-${suffix}`;
  }
}

async function validateAssignedMentor(mentorId) {
  if (!mentorId) {
    return null;
  }
  assertValidObjectId(mentorId, 'Invalid mentor identifier.');
  const mentor = await User.findById(mentorId).select('role isActive').lean();
  if (!mentor || mentor.role !== ROLES.MENTOR || !mentor.isActive) {
    throw new AppError('Assigned mentor must be an active MENTOR account.', 400, {
      code: 'INVALID_MENTOR',
    });
  }
  return mentor._id;
}

function sanitizeInternshipPayload(data) {
  const stipendType = STIPEND_TYPES.includes(data.stipendType) ? data.stipendType : 'UNPAID';
  const rawStipend = Number(data.stipend || 0);
  if (Number.isNaN(rawStipend) || rawStipend < 0) {
    throw new AppError('Stipend cannot be negative.', 400, { code: 'INVALID_STIPEND' });
  }

  const totalSeats = Number(data.totalSeats);
  if (!Number.isInteger(totalSeats) || totalSeats < 1) {
    throw new AppError('Total seats must be a whole number of at least 1.', 400, {
      code: 'INVALID_SEATS',
    });
  }

  const applicationDeadline = new Date(data.applicationDeadline);
  const startDate = new Date(data.startDate);
  const endDate = new Date(data.endDate);

  if (
    Number.isNaN(applicationDeadline.getTime()) ||
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime())
  ) {
    throw new AppError('Valid deadline, start date, and end date are required.', 400, {
      code: 'INVALID_DATES',
    });
  }

  if (endDate <= startDate) {
    throw new AppError('End date must be after start date.', 400, {
      code: 'INVALID_DATE_RANGE',
    });
  }

  return {
    title: String(data.title || '').trim(),
    shortDescription: String(data.shortDescription || '').trim(),
    description: String(data.description || '').trim(),
    domain: String(data.domain || '').trim(),
    category: String(data.category || '').trim(),
    requiredSkills: parseSkills(data.requiredSkills),
    eligibility: String(data.eligibility || '').trim(),
    duration: String(data.duration || '').trim(),
    workMode: data.workMode,
    location: String(data.location || '').trim(),
    stipendType,
    stipend: stipendType === 'UNPAID' ? 0 : rawStipend,
    totalSeats,
    applicationDeadline,
    startDate,
    endDate,
  };
}

async function createInternship(data, adminUserId) {
  const payload = sanitizeInternshipPayload(data);
  const assignedMentor = await validateAssignedMentor(data.assignedMentor);
  const slug = await generateUniqueSlug(payload.title);

  const internship = await Internship.create({
    ...payload,
    slug,
    status: INTERNSHIP_STATUSES.DRAFT,
    createdBy: adminUserId,
    assignedMentor,
  });

  return internship.toObject();
}

async function updateInternship(id, data) {
  assertValidObjectId(id);
  const internship = await Internship.findById(id);
  if (!internship) {
    throw new AppError('Internship not found.', 404, { code: 'NOT_FOUND' });
  }

  const payload = sanitizeInternshipPayload(data);
  if (payload.totalSeats < internship.occupiedSeats) {
    throw new AppError(
      `Total seats cannot be reduced below currently occupied seats (${internship.occupiedSeats}).`,
      400,
      { code: 'SEATS_BELOW_OCCUPIED' }
    );
  }

  const assignedMentor = await validateAssignedMentor(data.assignedMentor);
  if (payload.title !== internship.title) {
    internship.slug = await generateUniqueSlug(payload.title, internship._id);
  }

  Object.assign(internship, payload, { assignedMentor });
  await internship.save();

  return internship.toObject();
}

async function deleteInternship(id) {
  assertValidObjectId(id);
  const internship = await Internship.findById(id);
  if (!internship) {
    throw new AppError('Internship not found.', 404, { code: 'NOT_FOUND' });
  }

  const [acceptedApps, activeEnrollments] = await Promise.all([
    Application.countDocuments({
      internship: internship._id,
      status: APPLICATION_STATUSES.ACCEPTED,
    }),
    InternshipEnrollment.countDocuments({
      internship: internship._id,
      enrollmentStatus: ENROLLMENT_STATUSES.ACTIVE,
    }),
  ]);

  if (acceptedApps > 0 || activeEnrollments > 0) {
    throw new AppError(
      'Cannot delete an internship with accepted applications or active enrollments. Close or complete it instead.',
      400,
      { code: 'CANNOT_DELETE_ACTIVE_INTERNSHIP' }
    );
  }

  if (internship.status !== INTERNSHIP_STATUSES.DRAFT) {
    throw new AppError(
      'Only DRAFT internships can be deleted. Close or complete published internships instead.',
      400,
      { code: 'ONLY_DRAFT_DELETABLE' }
    );
  }

  await Application.deleteMany({ internship: internship._id });
  await Internship.deleteOne({ _id: internship._id });
  return true;
}

async function publishInternship(id) {
  assertValidObjectId(id);
  const internship = await Internship.findById(id);
  if (!internship) {
    throw new AppError('Internship not found.', 404, { code: 'NOT_FOUND' });
  }

  if (
    internship.status !== INTERNSHIP_STATUSES.DRAFT &&
    internship.status !== INTERNSHIP_STATUSES.CLOSED
  ) {
    throw new AppError(
      `Cannot publish an internship with status ${internship.status}.`,
      400,
      { code: 'INVALID_STATUS_TRANSITION' }
    );
  }

  internship.status = INTERNSHIP_STATUSES.PUBLISHED;
  await internship.save();
  return internship.toObject();
}

async function closeInternship(id) {
  assertValidObjectId(id);
  const internship = await Internship.findById(id);
  if (!internship) {
    throw new AppError('Internship not found.', 404, { code: 'NOT_FOUND' });
  }

  if (internship.status !== INTERNSHIP_STATUSES.PUBLISHED) {
    throw new AppError('Only PUBLISHED internships can be closed.', 400, {
      code: 'INVALID_STATUS_TRANSITION',
    });
  }

  internship.status = INTERNSHIP_STATUSES.CLOSED;
  await internship.save();
  return internship.toObject();
}

async function completeInternship(id) {
  assertValidObjectId(id);
  const internship = await Internship.findById(id);
  if (!internship) {
    throw new AppError('Internship not found.', 404, { code: 'NOT_FOUND' });
  }

  if (
    internship.status !== INTERNSHIP_STATUSES.PUBLISHED &&
    internship.status !== INTERNSHIP_STATUSES.CLOSED
  ) {
    throw new AppError('Only PUBLISHED or CLOSED internships can be marked completed.', 400, {
      code: 'INVALID_STATUS_TRANSITION',
    });
  }

  internship.status = INTERNSHIP_STATUSES.COMPLETED;
  await internship.save();
  return internship.toObject();
}

async function attachApplicationCounts(internships) {
  if (!internships.length) {
    return [];
  }
  const ids = internships.map((item) => item._id);
  const counts = await Application.aggregate([
    { $match: { internship: { $in: ids } } },
    { $group: { _id: '$internship', count: { $sum: 1 } } },
  ]);

  const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
  return internships.map((item) => ({
    ...item,
    applicationCount: countMap.get(String(item._id)) || 0,
    availableSeats: Math.max(0, (item.totalSeats || 0) - (item.occupiedSeats || 0)),
  }));
}

async function listAdminInternships({
  search = '',
  status = '',
  domain = '',
  workMode = '',
  page = 1,
  limit = 10,
} = {}) {
  const query = {};
  const trimmedSearch = String(search || '').trim();
  if (trimmedSearch) {
    const pattern = new RegExp(escapeRegex(trimmedSearch), 'i');
    query.$or = [{ title: pattern }, { domain: pattern }, { category: pattern }];
  }

  if (status && INTERNSHIP_STATUS_LIST.includes(status)) {
    query.status = status;
  }

  const trimmedDomain = String(domain || '').trim();
  if (trimmedDomain) {
    query.domain = new RegExp(`^${escapeRegex(trimmedDomain)}$`, 'i');
  }

  if (workMode && WORK_MODES.includes(workMode)) {
    query.workMode = workMode;
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const requestedPage = Math.max(Number(page) || 1, 1);

  const total = await Internship.countDocuments(query);
  const totalPages = Math.max(Math.ceil(total / safeLimit), 1);
  const currentPage = Math.min(requestedPage, totalPages);
  const skip = (currentPage - 1) * safeLimit;

  const rawInternships = await Internship.find(query)
    .populate('assignedMentor', 'name email')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(safeLimit)
    .lean();

  const internships = await attachApplicationCounts(rawInternships);

  return {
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
      search: trimmedSearch,
      status: query.status || '',
      domain: trimmedDomain,
      workMode: query.workMode || '',
    },
  };
}

async function listPublicInternships({
  search = '',
  domain = '',
  workMode = '',
  stipendType = '',
  page = 1,
  limit = 9,
} = {}) {
  const query = { status: INTERNSHIP_STATUSES.PUBLISHED };

  const trimmedSearch = String(search || '').trim();
  if (trimmedSearch) {
    const pattern = new RegExp(escapeRegex(trimmedSearch), 'i');
    query.$or = [{ title: pattern }, { shortDescription: pattern }, { domain: pattern }];
  }

  const trimmedDomain = String(domain || '').trim();
  if (trimmedDomain) {
    query.domain = new RegExp(`^${escapeRegex(trimmedDomain)}$`, 'i');
  }

  if (workMode && WORK_MODES.includes(workMode)) {
    query.workMode = workMode;
  }

  if (stipendType && STIPEND_TYPES.includes(stipendType)) {
    query.stipendType = stipendType;
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 9, 1), 50);
  const requestedPage = Math.max(Number(page) || 1, 1);

  const [total, domains] = await Promise.all([
    Internship.countDocuments(query),
    Internship.distinct('domain', { status: INTERNSHIP_STATUSES.PUBLISHED }),
  ]);

  const totalPages = Math.max(Math.ceil(total / safeLimit), 1);
  const currentPage = Math.min(requestedPage, totalPages);
  const skip = (currentPage - 1) * safeLimit;

  const rawInternships = await Internship.find(query)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(safeLimit)
    .lean();

  const internships = rawInternships.map((item) => ({
    ...item,
    availableSeats: Math.max(0, (item.totalSeats || 0) - (item.occupiedSeats || 0)),
  }));

  return {
    internships,
    domains: domains.sort(),
    pagination: {
      total,
      page: currentPage,
      limit: safeLimit,
      totalPages,
      hasPrev: currentPage > 1,
      hasNext: currentPage < totalPages,
    },
    filters: {
      search: trimmedSearch,
      domain: trimmedDomain,
      workMode: query.workMode || '',
      stipendType: query.stipendType || '',
    },
  };
}

async function getPublicInternshipBySlug(slug) {
  const internship = await Internship.findOne({
    slug: String(slug || '').trim().toLowerCase(),
    status: INTERNSHIP_STATUSES.PUBLISHED,
  })
    .populate('assignedMentor', 'name')
    .lean();

  if (!internship) {
    throw new AppError('Internship opportunity not found.', 404, { code: 'NOT_FOUND' });
  }

  return {
    ...internship,
    availableSeats: Math.max(0, (internship.totalSeats || 0) - (internship.occupiedSeats || 0)),
  };
}

async function getInternshipByIdOrSlugForApi(idOrSlug, includeAllStatuses = false) {
  const filter = mongoose.Types.ObjectId.isValid(idOrSlug)
    ? { _id: idOrSlug }
    : { slug: String(idOrSlug || '').trim().toLowerCase() };

  if (!includeAllStatuses) {
    filter.status = INTERNSHIP_STATUSES.PUBLISHED;
  }

  const internship = await Internship.findOne(filter)
    .populate('assignedMentor', 'name email')
    .lean();

  if (!internship) {
    throw new AppError('Internship not found.', 404, { code: 'NOT_FOUND' });
  }

  return {
    ...internship,
    availableSeats: Math.max(0, (internship.totalSeats || 0) - (internship.occupiedSeats || 0)),
  };
}

async function getAdminInternshipById(id) {
  assertValidObjectId(id);

  const internship = await Internship.findById(id)
    .populate('createdBy', 'name email')
    .populate('assignedMentor', 'name email')
    .lean();

  if (!internship) {
    throw new AppError('Internship not found.', 404, { code: 'NOT_FOUND' });
  }

  const [applicationCount, acceptedCount, pendingCount, enrollments] = await Promise.all([
    Application.countDocuments({ internship: internship._id }),
    Application.countDocuments({ internship: internship._id, status: APPLICATION_STATUSES.ACCEPTED }),
    Application.countDocuments({
      internship: internship._id,
      status: { $in: [APPLICATION_STATUSES.SUBMITTED, APPLICATION_STATUSES.UNDER_REVIEW] },
    }),
    InternshipEnrollment.find({ internship: internship._id })
      .populate('intern', 'name email phone')
      .populate('mentor', 'name email')
      .sort({ enrollmentDate: -1 })
      .lean(),
  ]);

  return {
    internship: {
      ...internship,
      availableSeats: Math.max(0, (internship.totalSeats || 0) - (internship.occupiedSeats || 0)),
      applicationCount,
      acceptedCount,
      pendingCount,
    },
    enrollments,
  };
}

module.exports = {
  createInternship,
  updateInternship,
  deleteInternship,
  publishInternship,
  closeInternship,
  completeInternship,
  listAdminInternships,
  listPublicInternships,
  getPublicInternshipBySlug,
  getInternshipByIdOrSlugForApi,
  getAdminInternshipById,
  parseSkills,
};
