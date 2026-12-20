const { body } = require('express-validator');

const updateProfileValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Full name is required.')
    .isLength({ min: 2, max: 100 })
    .withMessage('Full name must be between 2 and 100 characters.'),
  body('phone')
    .trim()
    .notEmpty()
    .withMessage('Phone number is required.')
    .isLength({ min: 7, max: 20 })
    .withMessage('Phone number must be between 7 and 20 characters.')
    .matches(/^[+\d\s()-]+$/)
    .withMessage('Phone number contains invalid characters.'),
];

const changePasswordValidation = [
  body('currentPassword')
    .notEmpty()
    .withMessage('Current password is required.'),
  body('newPassword')
    .isString()
    .isLength({ min: 8, max: 128 })
    .withMessage('New password must be between 8 and 128 characters.')
    .matches(/[a-z]/)
    .withMessage('New password must contain at least one lowercase letter.')
    .matches(/[A-Z]/)
    .withMessage('New password must contain at least one uppercase letter.')
    .matches(/[0-9]/)
    .withMessage('New password must contain at least one number.')
    .custom((value, { req }) => value !== req.body.currentPassword)
    .withMessage('New password must be different from your current password.'),
  body('confirmNewPassword')
    .notEmpty()
    .withMessage('Please confirm your new password.')
    .custom((value, { req }) => value === req.body.newPassword)
    .withMessage('New passwords do not match.'),
];

module.exports = {
  updateProfileValidation,
  changePasswordValidation,
};
