const mongoose = require('mongoose');
const {
  CERTIFICATE_STATUSES,
  CERTIFICATE_STATUS_LIST,
} = require('../config/constants');

const certificateSchema = new mongoose.Schema(
  {
    certificateId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    intern: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    internship: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Internship',
      required: true,
    },
    enrollment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InternshipEnrollment',
      required: true,
    },
    issuedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    issueDate: {
      type: Date,
      default: Date.now,
    },
    completionDate: {
      type: Date,
      required: true,
    },
    skills: {
      type: [String],
      default: [],
    },
    finalScore: {
      type: Number,
      default: null,
    },
    grade: {
      type: String,
      default: null,
      trim: true,
    },
    pdfPath: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: {
        values: CERTIFICATE_STATUS_LIST,
        message: 'Invalid certificate status',
      },
      default: CERTIFICATE_STATUSES.ISSUED,
    },
    revokedReason: {
      type: String,
      default: '',
      trim: true,
    },
    revokedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    verificationCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

certificateSchema.index(
  { intern: 1, internship: 1 },
  {
    unique: true,
    partialFilterExpression: { status: CERTIFICATE_STATUSES.ISSUED },
  }
);
certificateSchema.index({ intern: 1, createdAt: -1 });

module.exports = mongoose.model('Certificate', certificateSchema);
