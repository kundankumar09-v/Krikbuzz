const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'krikbuzz-super-secret-key-change-in-production-min-32-chars';

function parseExpiresIn(raw) {
  if (!raw) return '24h';
  const asNum = Number(raw);
  if (!Number.isNaN(asNum) && Number.isFinite(asNum)) {
    // Env historically used milliseconds (e.g. 86400000 = 24h), whereas jsonwebtoken expects seconds for numbers.
    if (asNum > 604800) {
      return Math.floor(asNum / 1000);
    }
    return asNum;
  }
  return String(raw);
}

const JWT_EXPIRATION = parseExpiresIn(process.env.JWT_EXPIRATION);

function generateToken(user) {
  return jwt.sign(
    { userId: user._id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRATION }
  );
}

function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

module.exports = { generateToken, verifyToken, JWT_SECRET, parseExpiresIn };
