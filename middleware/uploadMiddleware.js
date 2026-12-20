const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const AppError = require('../utils/AppError');

const PROFILE_UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'profiles');
const MAX_PROFILE_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

function ensureUploadDir() {
  if (!fs.existsSync(PROFILE_UPLOAD_DIR)) {
    fs.mkdirSync(PROFILE_UPLOAD_DIR, { recursive: true });
  }
}

const storage = multer.diskStorage({
  destination(_req, _file, cb) {
    ensureUploadDir();
    cb(null, PROFILE_UPLOAD_DIR);
  },
  filename(_req, file, cb) {
    const ext = ALLOWED_MIME_TO_EXT[file.mimetype] || '.jpg';
    const uniqueName = `profile-${crypto.randomUUID()}${ext}`;
    cb(null, uniqueName);
  },
});

function fileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const validExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext);
  const validMime = Boolean(ALLOWED_MIME_TO_EXT[file.mimetype]);

  if (!validExt || !validMime) {
    return cb(
      new AppError('Only JPG, PNG, and WEBP image files are allowed for profile photos.', 400, {
        code: 'INVALID_FILE_TYPE',
      })
    );
  }

  return cb(null, true);
}

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_PROFILE_IMAGE_BYTES,
    files: 1,
  },
});

function uploadProfileImage(req, res, next) {
  const singleUpload = upload.single('profileImage');
  singleUpload(req, res, (err) => {
    if (!err) {
      return next();
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        req.fileValidationError = 'Profile image must not exceed 2 MB.';
        return next();
      }
      req.fileValidationError = err.message;
      return next();
    }
    if (err instanceof AppError) {
      req.fileValidationError = err.message;
      return next();
    }
    return next(err);
  });
}

function removeUploadedFile(publicPath) {
  if (!publicPath || typeof publicPath !== 'string') {
    return;
  }
  const normalized = publicPath.replace(/\\/g, '/');
  if (!normalized.startsWith('/uploads/profiles/')) {
    return;
  }
  const filename = path.basename(normalized);
  const fullPath = path.join(PROFILE_UPLOAD_DIR, filename);
  if (fs.existsSync(fullPath)) {
    fs.unlink(fullPath, () => {});
  }
}

module.exports = {
  uploadProfileImage,
  removeUploadedFile,
  PROFILE_UPLOAD_DIR,
  MAX_PROFILE_IMAGE_BYTES,
};
