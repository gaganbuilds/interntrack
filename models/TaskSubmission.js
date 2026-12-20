const mongoose = require('mongoose');
const {
  SUBMISSION_STATUSES,
  SUBMISSION_STATUS_LIST,
} = require('../config/constants');

const submissionFileSchema = new mongoose.Schema(
  {
    fileId: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    path: { type: String, required: true },
  },
  { _id: false }
);

const versionSnapshotSchema = new mongoose.Schema(
  {
    version: { type: Number, required: true },
    submissionText: { type: String, default: '' },
    submissionUrl: { type: String, default: '' },
    submissionFiles: { type: [submissionFileSchema], default: [] },
    submittedAt: { type: Date, required: true },
  },
  { _id: false }
);

const taskSubmissionSchema = new mongoose.Schema(
  {
    task: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InternshipTask',
      required: true,
    },
    intern: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    submissionText: {
      type: String,
      default: '',
      trim: true,
      maxlength: [8000, 'Submission text must not exceed 8000 characters'],
    },
    submissionFiles: {
      type: [submissionFileSchema],
      default: [],
    },
    submissionUrl: {
      type: String,
      default: '',
      trim: true,
    },
    status: {
      type: String,
      enum: {
        values: SUBMISSION_STATUS_LIST,
        message: 'Invalid submission status',
      },
      default: SUBMISSION_STATUSES.SUBMITTED,
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
    lastUpdatedAt: {
      type: Date,
      default: Date.now,
    },
    version: {
      type: Number,
      default: 1,
      min: 1,
    },
    versionHistory: {
      type: [versionSnapshotSchema],
      default: [],
    },
    reviewRemarks: {
      type: String,
      default: '',
      trim: true,
      maxlength: [2000, 'Review remarks must not exceed 2000 characters'],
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
  },
  {
    timestamps: true,
  }
);

taskSubmissionSchema.index({ task: 1, intern: 1 }, { unique: true });
taskSubmissionSchema.index({ status: 1, submittedAt: -1 });
taskSubmissionSchema.index({ intern: 1, status: 1 });

module.exports = mongoose.model('TaskSubmission', taskSubmissionSchema);
