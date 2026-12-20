const mongoose = require('mongoose');
const { EVALUATION_RESULT_LIST } = require('../config/constants');

const criterionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    score: { type: Number, required: true, min: 0 },
    maxScore: { type: Number, required: true, min: 1 },
    remarks: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const evaluationSnapshotSchema = new mongoose.Schema(
  {
    score: { type: Number, required: true },
    maxScore: { type: Number, required: true },
    result: { type: String, required: true },
    overallFeedback: { type: String, default: '' },
    evaluator: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    evaluatedAt: { type: Date, required: true },
  },
  { _id: false }
);

const taskEvaluationSchema = new mongoose.Schema(
  {
    task: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InternshipTask',
      required: true,
    },
    submission: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TaskSubmission',
      required: true,
      unique: true,
    },
    intern: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    evaluator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    score: {
      type: Number,
      required: true,
      min: [0, 'Score cannot be negative'],
    },
    maxScore: {
      type: Number,
      required: true,
      default: 100,
      min: [1, 'Max score must be at least 1'],
    },
    criteria: {
      type: [criterionSchema],
      default: [],
    },
    strengths: {
      type: String,
      default: '',
      trim: true,
      maxlength: [2000, 'Strengths must not exceed 2000 characters'],
    },
    improvements: {
      type: String,
      default: '',
      trim: true,
      maxlength: [2000, 'Improvements must not exceed 2000 characters'],
    },
    overallFeedback: {
      type: String,
      default: '',
      trim: true,
      maxlength: [3000, 'Overall feedback must not exceed 3000 characters'],
    },
    result: {
      type: String,
      enum: {
        values: EVALUATION_RESULT_LIST,
        message: 'Invalid evaluation result',
      },
      required: true,
    },
    evaluatedAt: {
      type: Date,
      default: Date.now,
    },
    evaluationHistory: {
      type: [evaluationSnapshotSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

taskEvaluationSchema.index({ intern: 1, evaluatedAt: -1 });
taskEvaluationSchema.index({ task: 1, intern: 1 });

module.exports = mongoose.model('TaskEvaluation', taskEvaluationSchema);
