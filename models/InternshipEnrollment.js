const mongoose = require('mongoose');
const {
  ENROLLMENT_STATUSES,
  ENROLLMENT_STATUS_LIST,
} = require('../config/constants');

const internshipEnrollmentSchema = new mongoose.Schema(
  {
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
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Application',
      required: true,
      unique: true,
    },
    mentor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    enrollmentStatus: {
      type: String,
      enum: {
        values: ENROLLMENT_STATUS_LIST,
        message: 'Invalid enrollment status',
      },
      default: ENROLLMENT_STATUSES.ACTIVE,
    },
    enrollmentDate: {
      type: Date,
      default: Date.now,
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

internshipEnrollmentSchema.index({ intern: 1, internship: 1 }, { unique: true });
internshipEnrollmentSchema.index({ mentor: 1, enrollmentStatus: 1 });
internshipEnrollmentSchema.index({ enrollmentStatus: 1, createdAt: -1 });

module.exports = mongoose.model('InternshipEnrollment', internshipEnrollmentSchema);
