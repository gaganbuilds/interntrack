const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const PDFDocument = require('pdfkit');
const Certificate = require('../models/Certificate');
const InternshipEnrollment = require('../models/InternshipEnrollment');
const InternshipTask = require('../models/InternshipTask');
const TaskSubmission = require('../models/TaskSubmission');
const TaskEvaluation = require('../models/TaskEvaluation');
const {
  ROLES,
  INTERNSHIP_STATUSES,
  ENROLLMENT_STATUSES,
  TASK_STATUSES,
  SUBMISSION_STATUSES,
  CERTIFICATE_STATUSES,
  NOTIFICATION_TYPES,
} = require('../config/constants');
const AppError = require('../utils/AppError');
const notificationService = require('./notificationService');

const CERTIFICATE_DIR = path.join(__dirname, '..', 'private_uploads', 'certificates');

function ensureCertificateDir() {
  if (!fs.existsSync(CERTIFICATE_DIR)) {
    fs.mkdirSync(CERTIFICATE_DIR, { recursive: true });
  }
}

function assertValidObjectId(id, message = 'Invalid identifier.') {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(message, 400, { code: 'INVALID_ID' });
  }
}

function computeGrade(score) {
  if (score === null || score === undefined) return 'PASS';
  if (score >= 90) return 'A+';
  if (score >= 80) return 'A';
  if (score >= 70) return 'B';
  if (score >= 60) return 'C';
  return 'PASS';
}

async function checkInternEligibility(enrollmentId) {
  assertValidObjectId(enrollmentId, 'Invalid enrollment identifier.');

  const enrollment = await InternshipEnrollment.findById(enrollmentId)
    .populate('intern', 'name email isActive')
    .populate('internship', 'title domain duration requiredSkills status endDate')
    .populate('mentor', 'name email')
    .lean();

  if (!enrollment) {
    throw new AppError('Enrollment record not found.', 404, { code: 'NOT_FOUND' });
  }

  const reasons = [];

  if (enrollment.enrollmentStatus === ENROLLMENT_STATUSES.TERMINATED) {
    reasons.push('Enrollment has been terminated.');
  }

  if (!enrollment.internship || enrollment.internship.status !== INTERNSHIP_STATUSES.COMPLETED) {
    reasons.push('Internship must be marked COMPLETED before issuing a certificate.');
  }

  const assignedTasks = await InternshipTask.find({
    internship: enrollment.internship._id,
    assignedInterns: enrollment.intern._id,
    status: { $in: [TASK_STATUSES.PUBLISHED, TASK_STATUSES.CLOSED] },
  })
    .select('_id title')
    .lean();

  if (assignedTasks.length === 0) {
    reasons.push('At least one mandatory task must be assigned and completed.');
  }

  const taskIds = assignedTasks.map((t) => t._id);
  const submissions = taskIds.length
    ? await TaskSubmission.find({
        task: { $in: taskIds },
        intern: enrollment.intern._id,
      })
        .select('_id task status')
        .lean()
    : [];

  const subByTask = new Map(submissions.map((s) => [String(s.task), s]));
  const unapprovedCount = assignedTasks.filter((t) => {
    const sub = subByTask.get(String(t._id));
    return !sub || sub.status !== SUBMISSION_STATUSES.APPROVED;
  }).length;

  if (unapprovedCount > 0) {
    reasons.push(`${unapprovedCount} assigned task(s) are not yet approved.`);
  }

  const submissionIds = submissions.map((s) => s._id);
  const evaluations = submissionIds.length
    ? await TaskEvaluation.find({ submission: { $in: submissionIds } }).lean()
    : [];

  if (assignedTasks.length > 0 && evaluations.length < assignedTasks.length) {
    reasons.push('All approved task submissions must have completed evaluations.');
  }

  let finalScore = null;
  if (evaluations.length > 0) {
    const avgPct =
      evaluations.reduce((sum, ev) => sum + (ev.score / ev.maxScore) * 100, 0) /
      evaluations.length;
    finalScore = Math.round(avgPct * 100) / 100;
  }

  const activeCertificate = await Certificate.findOne({
    intern: enrollment.intern._id,
    internship: enrollment.internship._id,
    status: CERTIFICATE_STATUSES.ISSUED,
  }).lean();

  return {
    enrollment,
    eligible: reasons.length === 0,
    reasons,
    totalTasks: assignedTasks.length,
    approvedTasks: assignedTasks.length - unapprovedCount,
    evaluatedTasks: evaluations.length,
    finalScore,
    grade: computeGrade(finalScore),
    activeCertificate,
  };
}

async function listCertificateManagementData() {
  const [enrollments, certificates] = await Promise.all([
    InternshipEnrollment.find({
      enrollmentStatus: { $ne: ENROLLMENT_STATUSES.TERMINATED },
    })
      .populate('intern', 'name email')
      .populate('internship', 'title status endDate')
      .sort({ createdAt: -1 })
      .lean(),
    Certificate.find({})
      .populate('intern', 'name email')
      .populate('internship', 'title')
      .populate('issuedBy', 'name')
      .sort({ issueDate: -1 })
      .lean(),
  ]);

  const candidates = await Promise.all(
    enrollments.map((en) => checkInternEligibility(en._id))
  );

  return { candidates, certificates };
}

function generateCertificatePdf({
  certificateId,
  verificationCode,
  internName,
  internshipTitle,
  duration,
  skills,
  finalScore,
  grade,
  issueDate,
  completionDate,
  issuerName,
}) {
  ensureCertificateDir();
  const pdfPath = path.join(CERTIFICATE_DIR, `cert-${certificateId}.pdf`);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 50 });
    const stream = fs.createWriteStream(pdfPath);

    stream.on('finish', () => resolve(pdfPath));
    stream.on('error', reject);
    doc.on('error', reject);

    doc.pipe(stream);

    // Border
    doc
      .rect(24, 24, doc.page.width - 48, doc.page.height - 48)
      .lineWidth(3)
      .strokeColor('#059669')
      .stroke();

    doc
      .rect(34, 34, doc.page.width - 68, doc.page.height - 68)
      .lineWidth(1)
      .strokeColor('#d1fae5')
      .stroke();

    // Header
    doc
      .fillColor('#059669')
      .fontSize(14)
      .font('Helvetica-Bold')
      .text('LEARNDEPTH ACADEMY  |  INTERNTRACK', { align: 'center' });

    doc.moveDown(0.8);
    doc
      .fillColor('#0f172a')
      .fontSize(30)
      .font('Helvetica-Bold')
      .text('Certificate of Completion', { align: 'center' });

    doc.moveDown(0.8);
    doc
      .fillColor('#475569')
      .fontSize(13)
      .font('Helvetica')
      .text('This is to certify that', { align: 'center' });

    doc.moveDown(0.4);
    doc
      .fillColor('#047857')
      .fontSize(26)
      .font('Helvetica-Bold')
      .text(internName, { align: 'center' });

    doc.moveDown(0.5);
    doc
      .fillColor('#334155')
      .fontSize(13)
      .font('Helvetica')
      .text(
        `has successfully completed the "${internshipTitle}" (${duration || 'Internship Program'})`,
        { align: 'center' }
      );

    if (Array.isArray(skills) && skills.length > 0) {
      doc.moveDown(0.5);
      doc
        .fillColor('#475569')
        .fontSize(11)
        .text(`Verified Skills: ${skills.join(', ')}`, { align: 'center' });
    }

    if (finalScore !== null && finalScore !== undefined) {
      doc.moveDown(0.4);
      doc
        .fillColor('#0f172a')
        .fontSize(12)
        .font('Helvetica-Bold')
        .text(`Performance Score: ${finalScore}%   |   Grade: ${grade}`, { align: 'center' });
    }

    doc.moveDown(1.5);
    const y = doc.y;

    doc
      .fillColor('#475569')
      .fontSize(10)
      .font('Helvetica')
      .text(`Completion Date: ${new Date(completionDate).toLocaleDateString()}`, 70, y)
      .text(`Issue Date: ${new Date(issueDate).toLocaleDateString()}`, 70, y + 16);

    doc
      .text(`Issued By: ${issuerName}`, doc.page.width - 280, y, { width: 210, align: 'right' })
      .text(`Certificate ID: ${certificateId}`, doc.page.width - 280, y + 16, {
        width: 210,
        align: 'right',
      })
      .text(`Verification Code: ${verificationCode}`, doc.page.width - 280, y + 32, {
        width: 210,
        align: 'right',
      });

    doc.end();
  });
}

async function issueCertificate(enrollmentId, adminUser, { reissue = false } = {}) {
  const eligibility = await checkInternEligibility(enrollmentId);
  if (!eligibility.eligible) {
    throw new AppError(`Intern is not eligible: ${eligibility.reasons.join(' ')}`, 400, {
      code: 'NOT_ELIGIBLE',
    });
  }

  const { enrollment, finalScore, grade, activeCertificate } = eligibility;

  if (activeCertificate && !reissue) {
    throw new AppError('An active certificate has already been issued for this enrollment.', 409, {
      code: 'DUPLICATE_CERTIFICATE',
    });
  }

  if (activeCertificate && reissue) {
    await Certificate.updateOne(
      { _id: activeCertificate._id },
      {
        $set: {
          status: CERTIFICATE_STATUSES.REVOKED,
          revokedReason: 'Superseded by reissued certificate',
          revokedBy: adminUser._id,
          revokedAt: new Date(),
        },
      }
    );
  }

  const year = new Date().getFullYear();
  const certificateId = `IT-CERT-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const verificationCode = crypto.randomBytes(6).toString('hex').toUpperCase();
  const issueDate = new Date();
  const completionDate = enrollment.internship.endDate || issueDate;

  const pdfPath = await generateCertificatePdf({
    certificateId,
    verificationCode,
    internName: enrollment.intern.name,
    internshipTitle: enrollment.internship.title,
    duration: enrollment.internship.duration,
    skills: enrollment.internship.requiredSkills || [],
    finalScore,
    grade,
    issueDate,
    completionDate,
    issuerName: adminUser.name || 'InternTrack Administration',
  });

  const certificate = await Certificate.create({
    certificateId,
    intern: enrollment.intern._id,
    internship: enrollment.internship._id,
    enrollment: enrollment._id,
    issuedBy: adminUser._id,
    issueDate,
    completionDate,
    skills: enrollment.internship.requiredSkills || [],
    finalScore,
    grade,
    pdfPath,
    status: CERTIFICATE_STATUSES.ISSUED,
    verificationCode,
  });

  await InternshipEnrollment.updateOne(
    { _id: enrollment._id },
    { $set: { enrollmentStatus: ENROLLMENT_STATUSES.COMPLETED } }
  );

  await notificationService.createNotification({
    recipient: enrollment.intern._id,
    title: `Certificate Issued: ${enrollment.internship.title}`,
    message: `Your completion certificate (${certificateId}) is ready for download.`,
    type: NOTIFICATION_TYPES.CERTIFICATE_ISSUED,
    relatedEntityType: 'Certificate',
    relatedEntityId: certificate._id,
    actionUrl: `/intern/certificates`,
  });

  return certificate.toObject();
}

async function revokeCertificate(idOrCertId, reason, adminUser) {
  const filter = mongoose.Types.ObjectId.isValid(idOrCertId)
    ? { _id: idOrCertId }
    : { certificateId: String(idOrCertId).trim() };

  const cert = await Certificate.findOne(filter);
  if (!cert) {
    throw new AppError('Certificate not found.', 404, { code: 'NOT_FOUND' });
  }

  if (cert.status === CERTIFICATE_STATUSES.REVOKED) {
    throw new AppError('Certificate is already revoked.', 400, { code: 'ALREADY_REVOKED' });
  }

  cert.status = CERTIFICATE_STATUSES.REVOKED;
  cert.revokedReason = String(reason || 'Revoked by administrator').trim();
  cert.revokedBy = adminUser._id;
  cert.revokedAt = new Date();
  await cert.save();

  return cert.toObject();
}

async function listInternCertificates(internId) {
  return Certificate.find({ intern: internId })
    .populate('internship', 'title domain duration')
    .sort({ issueDate: -1 })
    .lean();
}

async function getCertificateForUser(idOrCertId, user) {
  const filter = mongoose.Types.ObjectId.isValid(idOrCertId)
    ? { _id: idOrCertId }
    : { certificateId: String(idOrCertId).trim() };

  const cert = await Certificate.findOne(filter)
    .populate('intern', 'name email')
    .populate('internship', 'title domain duration')
    .populate('issuedBy', 'name')
    .lean();

  if (!cert) {
    throw new AppError('Certificate not found.', 404, { code: 'NOT_FOUND' });
  }

  if (user.role !== ROLES.ADMIN && String(cert.intern._id) !== String(user._id)) {
    throw new AppError('You do not have permission to access this certificate.', 403, {
      code: 'FORBIDDEN',
    });
  }

  return cert;
}

async function getAuthorizedCertificatePdf(idOrCertId, user) {
  const cert = await getCertificateForUser(idOrCertId, user);
  if (!cert.pdfPath || !fs.existsSync(cert.pdfPath)) {
    throw new AppError('Certificate PDF file not found.', 404, { code: 'PDF_NOT_FOUND' });
  }
  return {
    filePath: cert.pdfPath,
    downloadName: `${cert.certificateId}.pdf`,
  };
}

async function verifyPublicCertificate(identifier) {
  const clean = String(identifier || '').trim();
  if (!clean) {
    return null;
  }

  const cert = await Certificate.findOne({
    $or: [{ certificateId: clean }, { verificationCode: clean }],
  })
    .populate('intern', 'name')
    .populate('internship', 'title')
    .lean();

  if (!cert) {
    return null;
  }

  // Strictly expose ONLY non-sensitive verification metadata
  return {
    valid: cert.status === CERTIFICATE_STATUSES.ISSUED,
    status: cert.status,
    certificateId: cert.certificateId,
    verificationCode: cert.verificationCode,
    internName: cert.intern ? cert.intern.name : 'Verified Intern',
    internshipTitle: cert.internship ? cert.internship.title : 'Internship Program',
    issueDate: cert.issueDate,
    completionDate: cert.completionDate,
    revokedAt: cert.revokedAt || null,
  };
}

module.exports = {
  checkInternEligibility,
  listCertificateManagementData,
  issueCertificate,
  revokeCertificate,
  listInternCertificates,
  getCertificateForUser,
  getAuthorizedCertificatePdf,
  verifyPublicCertificate,
};
