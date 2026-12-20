const { validationResult } = require('express-validator');
const AppError = require('../utils/AppError');

function handleApiValidation(req, _res, next) {
  const errors = validationResult(req);
  if (errors.isEmpty()) {
    return next();
  }

  const formatted = errors.array({ onlyFirstError: true }).map((err) => ({
    field: err.path,
    message: err.msg,
  }));

  return next(
    new AppError('Validation failed.', 422, {
      code: 'VALIDATION_ERROR',
      details: formatted,
    })
  );
}

module.exports = {
  handleApiValidation,
};
