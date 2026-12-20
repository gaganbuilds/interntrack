const { body } = require('express-validator');
const { WORK_MODES, STIPEND_TYPES } = require('../config/constants');

const internshipValidation = [
  body('title')
    .trim()
    .notEmpty()
    .withMessage('Title is required.')
    .isLength({ min: 3, max: 150 })
    .withMessage('Title must be between 3 and 150 characters.'),
  body('shortDescription')
    .trim()
    .notEmpty()
    .withMessage('Short description is required.')
    .isLength({ max: 300 })
    .withMessage('Short description must not exceed 300 characters.'),
  body('description')
    .trim()
    .notEmpty()
    .withMessage('Full description is required.')
    .isLength({ min: 20 })
    .withMessage('Description must be at least 20 characters.'),
  body('domain').trim().notEmpty().withMessage('Domain is required.'),
  body('category').trim().notEmpty().withMessage('Category is required.'),
  body('eligibility').trim().notEmpty().withMessage('Eligibility criteria are required.'),
  body('duration').trim().notEmpty().withMessage('Duration is required.'),
  body('workMode')
    .trim()
    .isIn(WORK_MODES)
    .withMessage('Work mode must be REMOTE, HYBRID, or ONSITE.'),
  body('location').trim().notEmpty().withMessage('Location is required.'),
  body('stipendType')
    .trim()
    .isIn(STIPEND_TYPES)
    .withMessage('Stipend type must be PAID or UNPAID.'),
  body('stipend')
    .optional({ values: 'falsy' })
    .isFloat({ min: 0 })
    .withMessage('Stipend cannot be negative.'),
  body('totalSeats')
    .isInt({ min: 1 })
    .withMessage('Total seats must be at least 1.'),
  body('applicationDeadline')
    .isISO8601()
    .withMessage('Valid application deadline date is required.'),
  body('startDate')
    .isISO8601()
    .withMessage('Valid start date is required.'),
  body('endDate')
    .isISO8601()
    .withMessage('Valid end date is required.')
    .custom((value, { req }) => new Date(value) > new Date(req.body.startDate))
    .withMessage('End date must be after start date.'),
  body('assignedMentor')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('Invalid mentor identifier.'),
];

module.exports = {
  internshipValidation,
};
