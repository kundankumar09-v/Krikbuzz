const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'krikbuzz-super-secret-key-change-in-production-min-32-chars';
const JWT_EXPIRATION = process.env.JWT_EXPIRATION || '86400000';

function generateToken(user) {
  return jwt.sign(
    { userId: user._id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: parseInt(JWT_EXPIRATION) }
  );
}

function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

module.exports = { generateToken, verifyToken, JWT_SECRET };