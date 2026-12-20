const { body } = require('express-validator');
const {
  TASK_PRIORITIES,
  SUBMISSION_STATUS_LIST,
  EVALUATION_RESULT_LIST,
} = require('../config/constants');

const taskValidation = [
  body('internship')
    .trim()
    .notEmpty()
    .withMessage('Internship selection is required.')
    .isMongoId()
    .withMessage('Invalid internship identifier.'),
  body('title')
    .trim()
    .notEmpty()
    .withMessage('Task title is required.')
    .isLength({ min: 3, max: 160 })
    .withMessage('Task title must be between 3 and 160 characters.'),
  body('description')
    .trim()
    .notEmpty()
    .withMessage('Task description is required.')
    .isLength({ min: 10 })
    .withMessage('Task description must be at least 10 characters.'),
  body('instructions')
    .optional()
    .trim()
    .isLength({ max: 5000 })
    .withMessage('Instructions must not exceed 5000 characters.'),
  body('dueDate')
    .notEmpty()
    .withMessage('Due date is required.')
    .isISO8601()
    .withMessage('Due date must be a valid date.'),
  body('priority')
    .optional()
    .trim()
    .isIn(TASK_PRIORITIES)
    .withMessage('Priority must be LOW, MEDIUM, or HIGH.'),
];

const submissionValidation = [
  body('submissionText')
    .optional()
    .trim()
    .isLength({ max: 8000 })
    .withMessage('Submission text must not exceed 8000 characters.'),
  body('submissionUrl')
    .optional({ values: 'falsy' })
    .trim()
    .isURL({ protocols: ['http', 'https'], require_protocol: true })
    .withMessage('Project URL must be a valid http or https URL.'),
];

const reviewSubmissionValidation = [
  body('status')
    .trim()
    .notEmpty()
    .withMessage('Target review status is required.')
    .isIn(SUBMISSION_STATUS_LIST)
    .withMessage('Invalid submission status.'),
  body('reviewRemarks')
    .optional()
    .trim()
    .isLength({ max: 2000 })
    .withMessage('Review remarks must not exceed 2000 characters.'),
];

const evaluateSubmissionValidation = [
  body('score')
    .notEmpty()
    .withMessage('Score is required.')
    .isFloat({ min: 0 })
    .withMessage('Score must be a non-negative number.'),
  body('maxScore')
    .optional({ values: 'falsy' })
    .isFloat({ min: 1 })
    .withMessage('Max score must be at least 1.'),
  body('result')
    .trim()
    .notEmpty()
    .withMessage('Evaluation result is required.')
    .isIn(EVALUATION_RESULT_LIST)
    .withMessage('Result must be PASS, NEEDS_IMPROVEMENT, or FAIL.'),
  body('overallFeedback')
    .optional()
    .trim()
    .isLength({ max: 3000 })
    .withMessage('Overall feedback must not exceed 3000 characters.'),
];

module.exports = {
  taskValidation,
  submissionValidation,
  reviewSubmissionValidation,
  evaluateSubmissionValidation,
};
