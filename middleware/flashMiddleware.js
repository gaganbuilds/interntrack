const VALID_FLASH_TYPES = new Set(['success', 'error', 'warning', 'info']);

function flashMiddleware(req, res, next) {
  if (req.session && req.session.flash) {
    res.locals.flash = req.session.flash;
    delete req.session.flash;
  } else {
    res.locals.flash = {};
  }

  req.flash = (type, message) => {
    if (!req.session || !VALID_FLASH_TYPES.has(type) || !message) {
      return;
    }
    if (!req.session.flash) {
      req.session.flash = {};
    }
    if (!Array.isArray(req.session.flash[type])) {
      req.session.flash[type] = [];
    }
    req.session.flash[type].push(String(message));
  };

  return next();
}

module.exports = flashMiddleware;
