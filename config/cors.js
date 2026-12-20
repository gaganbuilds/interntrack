const cors = require('cors');
const { env } = require('./env');

function isSameHostOrigin(origin, req) {
  try {
    const parsed = new URL(origin);
    const host = req.get('host');
    return Boolean(host && parsed.host === host);
  } catch (_err) {
    return false;
  }
}

function corsOptionsDelegate(req, callback) {
  const origin = req.header('Origin');

  const isAllowed =
    !origin ||
    isSameHostOrigin(origin, req) ||
    env.corsOrigins.includes(origin);

  if (isAllowed) {
    return callback(null, {
      origin: true,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
    });
  }

  return callback(new Error('Not allowed by CORS policy'));
}

module.exports = cors(corsOptionsDelegate);
