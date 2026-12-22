const userMessageTimestamps = new Map();

const MAX_MESSAGES = 5;
const WINDOW_MS = 10000;

function isRateLimited(userId) {
  const now = Date.now();
  if (!userMessageTimestamps.has(userId)) {
    userMessageTimestamps.set(userId, []);
  }
  const timestamps = userMessageTimestamps.get(userId);

  // Remove old timestamps outside the window
  const valid = timestamps.filter(t => now - t <= WINDOW_MS);
  userMessageTimestamps.set(userId, valid);

  return valid.length >= MAX_MESSAGES;
}

function recordMessage(userId) {
  if (!userMessageTimestamps.has(userId)) {
    userMessageTimestamps.set(userId, []);
  }
  userMessageTimestamps.get(userId).push(Date.now());
}

function rateLimitChat(req, res, next) {
  const userId = req.user._id.toString();
  if (isRateLimited(userId)) {
    return res.status(429).json({ error: 'Rate limit exceeded. Max 5 messages per 10 seconds.' });
  }
  recordMessage(userId);
  next();
}

module.exports = { isRateLimited, recordMessage, rateLimitChat };