const mongoose = require('mongoose');
const {
  WORK_MODES,
  STIPEND_TYPES,
  INTERNSHIP_STATUSES,
  INTERNSHIP_STATUS_LIST,
} = require('../config/constants');

const internshipSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Internship title is required'],
      trim: true,
      minlength: [3, 'Title must be at least 3 characters'],
      maxlength: [150, 'Title must not exceed 150 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Slug is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      required: [true, 'Full description is required'],
      trim: true,
      minlength: [20, 'Description must be at least 20 characters'],
    },
    shortDescription: {
      type: String,
      required: [true, 'Short description is required'],
      trim: true,
      maxlength: [300, 'Short description must not exceed 300 characters'],
    },
    domain: {
      type: String,
      required: [true, 'Domain is required'],
      trim: true,
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      trim: true,
    },
    requiredSkills: {
      type: [String],
      default: [],
    },
    eligibility: {
      type: String,
      required: [true, 'Eligibility criteria are required'],
      trim: true,
    },
    duration: {
      type: String,
      required: [true, 'Duration is required'],
      trim: true,
    },
    workMode: {
      type: String,
      enum: {
        values: WORK_MODES,
        message: 'Invalid work mode',
      },
      required: [true, 'Work mode is required'],
    },
    location: {
      type: String,
      required: [true, 'Location is required'],
      trim: true,
    },
    stipend: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Stipend cannot be negative'],
    },
    stipendType: {
      type: String,
      enum: {
        values: STIPEND_TYPES,
        message: 'Invalid stipend type',
      },
      required: [true, 'Stipend type is required'],
    },
    totalSeats: {
      type: Number,
      required: [true, 'Total seats is required'],
      min: [1, 'Total seats must be at least 1'],
    },
    occupiedSeats: {
      type: Number,
      default: 0,
      min: [0, 'Occupied seats cannot be negative'],
    },
    applicationDeadline: {
      type: Date,
      required: [true, 'Application deadline is required'],
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
    },
    endDate: {
      type: Date,
      required: [true, 'End date is required'],
    },
    status: {
      type: String,
      enum: {
        values: INTERNSHIP_STATUS_LIST,
        message: 'Invalid internship status',
      },
      default: INTERNSHIP_STATUSES.DRAFT,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    assignedMentor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

internshipSchema.virtual('availableSeats').get(function getAvailableSeats() {
  return Math.max(0, (this.totalSeats || 0) - (this.occupiedSeats || 0));
});

internshipSchema.pre('validate', function validateDatesAndStipend(next) {
  if (this.startDate && this.endDate && this.endDate <= this.startDate) {
    this.invalidate('endDate', 'End date must be after start date.');
  }
  if (this.stipendType === 'UNPAID') {
    this.stipend = 0;
  }
  if (this.occupiedSeats > this.totalSeats) {
    this.invalidate('totalSeats', 'Total seats cannot be less than occupied seats.');
  }
  next();
});

internshipSchema.index({ status: 1, applicationDeadline: 1, createdAt: -1 });
internshipSchema.index({ domain: 1, workMode: 1, stipendType: 1 });
internshipSchema.index({ title: 'text', domain: 'text', category: 'text' });

module.exports = mongoose.model('Internship', internshipSchema);
