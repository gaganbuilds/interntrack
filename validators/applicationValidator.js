const { body } = require('express-validator');
const { APPLICATION_STATUS_LIST } = require('../config/constants');

const applyValidation = [
  body('coverLetter')
    .optional()
    .trim()
    .isLength({ max: 3000 })
    .withMessage('Cover letter must not exceed 3000 characters.'),
  body('relevantSkills')
    .optional()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Relevant skills must not exceed 500 characters.'),
];

const updateApplicationStatusValidation = [
  body('status')
    .trim()
    .notEmpty()
    .withMessage('Target status is required.')
    .isIn(APPLICATION_STATUS_LIST)
    .withMessage('Invalid application status.'),
  body('adminRemarks')
    .optional()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('Admin remarks must not exceed 1000 characters.'),
];

const assignMentorValidation = [
  body('mentorId')
    .trim()
    .notEmpty()
    .withMessage('Mentor selection is required.')
    .isMongoId()
    .withMessage('Invalid mentor identifier.'),
];

module.exports = {
  applyValidation,
  updateApplicationStatusValidation,
  assignMentorValidation,
};
