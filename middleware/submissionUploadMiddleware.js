const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const AppError = require('../utils/AppError');

const SUBMISSION_UPLOAD_DIR = path.join(__dirname, '..', 'private_uploads', 'submissions');
const TASK_UPLOAD_DIR = path.join(__dirname, '..', 'private_uploads', 'tasks');
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB per file
const MAX_FILES_COUNT = 5;

const ALLOWED_MIME_MAP = {
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/zip': '.zip',
  'application/x-zip-compressed': '.zip',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.doc', '.docx', '.zip', '.png', '.jpg', '.jpeg', '.webp']);

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function hasValidMagicBytes(filePath, ext) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buffer = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buffer, 0, 12, 0);
    fs.closeSync(fd);

    if (bytesRead < 4) return false;

    if (ext === '.pdf') {
      return buffer.slice(0, 5).toString('ascii') === '%PDF-';
    }
    if (ext === '.docx' || ext === '.zip') {
      return buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05);
    }
    if (ext === '.doc') {
      return buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0;
    }
    if (ext === '.png') {
      return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    }
    if (ext === '.jpg' || ext === '.jpeg') {
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (ext === '.webp') {
      return (
        bytesRead >= 12 &&
        buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
        buffer.slice(8, 12).toString('ascii') === 'WEBP'
      );
    }
    return false;
  } catch (_err) {
    return false;
  }
}

function removePrivateFiles(files = []) {
  files.forEach((file) => {
    const targetPath = typeof file === 'string' ? file : file && file.path;
    if (targetPath && fs.existsSync(targetPath)) {
      fs.unlink(targetPath, () => {});
    }
  });
}

function createPrivateFilesMiddleware(targetDir, fieldName = 'files') {
  const storage = multer.diskStorage({
    destination(_req, _file, cb) {
      ensureDir(targetDir);
      cb(null, targetDir);
    },
    filename(_req, file, cb) {
      const ext = ALLOWED_MIME_MAP[file.mimetype] || path.extname(file.originalname || '').toLowerCase();
      cb(null, `${fieldName}-${crypto.randomUUID()}${ext}`);
    },
  });

  const fileFilter = (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const validExt = ALLOWED_EXTENSIONS.has(ext);
    const validMime = Boolean(ALLOWED_MIME_MAP[file.mimetype]);
    if (!validExt || !validMime) {
      return cb(
        new AppError(
          'Only PDF, DOC, DOCX, ZIP, PNG, JPG, and WEBP files are allowed.',
          400,
          { code: 'INVALID_FILE_TYPE' }
        )
      );
    }
    return cb(null, true);
  };

  const uploader = multer({
    storage,
    fileFilter,
    limits: {
      fileSize: MAX_FILE_BYTES,
      files: MAX_FILES_COUNT,
    },
  }).array(fieldName, MAX_FILES_COUNT);

  return (req, res, next) => {
    uploader(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          req.fileValidationError =
            err.code === 'LIMIT_FILE_SIZE'
              ? 'Each uploaded file must not exceed 5 MB.'
              : err.message;
          return next();
        }
        if (err instanceof AppError) {
          req.fileValidationError = err.message;
          return next();
        }
        return next(err);
      }

      if (Array.isArray(req.files) && req.files.length > 0) {
        const invalidFile = req.files.find(
          (f) => !hasValidMagicBytes(f.path, path.extname(f.filename).toLowerCase())
        );
        if (invalidFile) {
          removePrivateFiles(req.files);
          req.files = [];
          req.fileValidationError = `File "${invalidFile.originalname}" content does not match its declared type.`;
        } else {
          req.uploadedPrivateFiles = req.files.map((f) => ({
            fileId: crypto.randomUUID(),
            originalName: f.originalname,
            mimeType: f.mimetype,
            size: f.size,
            path: f.path,
          }));
        }
      } else {
        req.uploadedPrivateFiles = [];
      }

      return next();
    });
  };
}

const uploadSubmissionFiles = createPrivateFilesMiddleware(SUBMISSION_UPLOAD_DIR, 'submissionFiles');
const uploadTaskAttachments = createPrivateFilesMiddleware(TASK_UPLOAD_DIR, 'attachments');

module.exports = {
  uploadSubmissionFiles,
  uploadTaskAttachments,
  removePrivateFiles,
  SUBMISSION_UPLOAD_DIR,
  TASK_UPLOAD_DIR,
};
