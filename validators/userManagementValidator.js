const { body, param } = require('express-validator');
const { ROLE_LIST } = require('../config/constants');

const userIdParamValidation = [
  param('id').isMongoId().withMessage('Invalid user identifier.'),
];

const updateUserStatusValidation = [
  ...userIdParamValidation,
  body('isActive')
    .notEmpty()
    .withMessage('Target account status is required.')
    .isIn(['true', 'false'])
    .withMessage('Account status must be true or false.'),
];

const updateUserRoleValidation = [
  ...userIdParamValidation,
  body('role')
    .trim()
    .notEmpty()
    .withMessage('Role is required.')
    .isIn(ROLE_LIST)
    .withMessage('Invalid role selected.'),
];

module.exports = {
  userIdParamValidation,
  updateUserStatusValidation,
  updateUserRoleValidation,
};
