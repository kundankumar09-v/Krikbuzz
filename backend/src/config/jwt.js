const jwt = require('jsonwebtoken');

// JWT_SECRET must be set in non-test environments
// Test environment can set JWT_SECRET_TEST or use the test-specific secret
const isTestEnv = process.env.NODE_ENV === 'test';
const JWT_SECRET = process.env.JWT_SECRET || (isTestEnv ? process.env.JWT_SECRET_TEST : null);

// Validate JWT secret on startup (fail-fast in non-test environments)
if (!isTestEnv) {
  if (!JWT_SECRET) {
    console.error('FATAL: JWT_SECRET environment variable is not set');
    console.error('Set JWT_SECRET with at least 32 characters before starting');
    process.exit(1);
  }
  if (JWT_SECRET.length < 32) {
    console.error('FATAL: JWT_SECRET must be at least 32 characters long');
    process.exit(1);
  }
}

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
  if (!JWT_SECRET && !isTestEnv) {
    throw new Error('JWT_SECRET not configured');
  }
  return jwt.sign(
    { userId: user._id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRATION }
  );
}

function verifyToken(token) {
  if (!JWT_SECRET && !isTestEnv) {
    throw new Error('JWT_SECRET not configured');
  }
  return jwt.verify(token, JWT_SECRET);
}

module.exports = { generateToken, verifyToken, JWT_SECRET, parseExpiresIn };
