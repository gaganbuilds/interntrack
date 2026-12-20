const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const AppError = require('../utils/AppError');

const RESUME_UPLOAD_DIR = path.join(__dirname, '..', 'private_uploads', 'resumes');
const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_RESUMES = {
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
};

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.doc', '.docx']);

function ensureResumeDir() {
  if (!fs.existsSync(RESUME_UPLOAD_DIR)) {
    fs.mkdirSync(RESUME_UPLOAD_DIR, { recursive: true });
  }
}

const storage = multer.diskStorage({
  destination(_req, _file, cb) {
    ensureResumeDir();
    cb(null, RESUME_UPLOAD_DIR);
  },
  filename(_req, file, cb) {
    const ext = ALLOWED_RESUMES[file.mimetype] || path.extname(file.originalname || '').toLowerCase();
    cb(null, `resume-${crypto.randomUUID()}${ext}`);
  },
});

function fileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const validExt = ALLOWED_EXTENSIONS.has(ext);
  const validMime = Boolean(ALLOWED_RESUMES[file.mimetype]);

  if (!validExt || !validMime) {
    return cb(
      new AppError('Only PDF, DOC, and DOCX resume files are allowed.', 400, {
        code: 'INVALID_RESUME_TYPE',
      })
    );
  }
  return cb(null, true);
}

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_RESUME_BYTES,
    files: 1,
  },
});

function hasValidMagicBytes(filePath, ext) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buffer = Buffer.alloc(8);
    const bytesRead = fs.readSync(fd, buffer, 0, 8, 0);
    fs.closeSync(fd);

    if (bytesRead < 4) {
      return false;
    }

    if (ext === '.pdf') {
      return buffer.slice(0, 5).toString('ascii') === '%PDF-';
    }
    if (ext === '.docx') {
      return buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
    }
    if (ext === '.doc') {
      return buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0;
    }
    return false;
  } catch (_err) {
    return false;
  }
}

function removePrivateResume(storedPath) {
  if (!storedPath || typeof storedPath !== 'string') {
    return;
  }
  const filename = path.basename(storedPath);
  const fullPath = path.join(RESUME_UPLOAD_DIR, filename);
  if (fs.existsSync(fullPath)) {
    fs.unlink(fullPath, () => {});
  }
}

function uploadResume(req, res, next) {
  const singleUpload = upload.single('resume');
  singleUpload(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        req.fileValidationError =
          err.code === 'LIMIT_FILE_SIZE'
            ? 'Resume file must not exceed 5 MB.'
            : err.message;
        return next();
      }
      if (err instanceof AppError) {
        req.fileValidationError = err.message;
        return next();
      }
      return next(err);
    }

    if (req.file) {
      const ext = path.extname(req.file.filename).toLowerCase();
      if (!hasValidMagicBytes(req.file.path, ext)) {
        removePrivateResume(req.file.path);
        req.file = undefined;
        req.fileValidationError = 'Uploaded file content does not match a valid PDF, DOC, or DOCX document.';
      }
    }

    return next();
  });
}

module.exports = {
  uploadResume,
  removePrivateResume,
  RESUME_UPLOAD_DIR,
  MAX_RESUME_BYTES,
};
