const mongoose = require('mongoose');
const {
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_STATUS_LIST,
} = require('../config/constants');

const privateFileSchema = new mongoose.Schema(
  {
    fileId: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    path: { type: String, required: true },
  },
  { _id: false }
);

const internshipTaskSchema = new mongoose.Schema(
  {
    internship: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Internship',
      required: true,
    },
    title: {
      type: String,
      required: [true, 'Task title is required'],
      trim: true,
      minlength: [3, 'Task title must be at least 3 characters'],
      maxlength: [160, 'Task title must not exceed 160 characters'],
    },
    description: {
      type: String,
      required: [true, 'Task description is required'],
      trim: true,
      minlength: [10, 'Task description must be at least 10 characters'],
    },
    instructions: {
      type: String,
      default: '',
      trim: true,
      maxlength: [5000, 'Instructions must not exceed 5000 characters'],
    },
    assignedInterns: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    assignedMentor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    dueDate: {
      type: Date,
      required: [true, 'Due date is required'],
    },
    priority: {
      type: String,
      enum: {
        values: TASK_PRIORITIES,
        message: 'Invalid task priority',
      },
      default: 'MEDIUM',
    },
    attachments: {
      type: [privateFileSchema],
      default: [],
    },
    status: {
      type: String,
      enum: {
        values: TASK_STATUS_LIST,
        message: 'Invalid task status',
      },
      default: TASK_STATUSES.DRAFT,
    },
    reminderSentWindows: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

internshipTaskSchema.index({ internship: 1, status: 1, dueDate: 1 });
internshipTaskSchema.index({ assignedInterns: 1, status: 1, dueDate: 1 });
internshipTaskSchema.index({ assignedMentor: 1, status: 1 });

module.exports = mongoose.model('InternshipTask', internshipTaskSchema);
