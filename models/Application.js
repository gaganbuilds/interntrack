const mongoose = require('mongoose');
const {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LIST,
} = require('../config/constants');

const statusHistorySchema = new mongoose.Schema(
  {
    fromStatus: { type: String, default: null },
    toStatus: { type: String, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    remarks: { type: String, default: '' },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const applicationSchema = new mongoose.Schema(
  {
    applicant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    internship: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Internship',
      required: true,
    },
    resume: {
      type: String,
      required: [true, 'Resume file is required'],
      trim: true,
    },
    resumeOriginalName: {
      type: String,
      default: '',
      trim: true,
    },
    resumeMimeType: {
      type: String,
      default: '',
      trim: true,
    },
    coverLetter: {
      type: String,
      default: '',
      trim: true,
      maxlength: [3000, 'Cover letter must not exceed 3000 characters'],
    },
    relevantSkills: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: {
        values: APPLICATION_STATUS_LIST,
        message: 'Invalid application status',
      },
      default: APPLICATION_STATUSES.SUBMITTED,
    },
    adminRemarks: {
      type: String,
      default: '',
      trim: true,
      maxlength: [1000, 'Admin remarks must not exceed 1000 characters'],
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    assignedMentor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

applicationSchema.index({ applicant: 1, internship: 1 }, { unique: true });
applicationSchema.index({ internship: 1, status: 1, createdAt: -1 });
applicationSchema.index({ applicant: 1, createdAt: -1 });
applicationSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Application', applicationSchema);
