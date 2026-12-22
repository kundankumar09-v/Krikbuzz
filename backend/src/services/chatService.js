const ChatMessage = require('../models/ChatMessage');
const User = require('../models/User');
const { moderateChat } = require('./aiService');
const { broadcastChat } = require('./wsService');
const { rateLimitChat } = require('../middleware/rateLimiter');

async function sendMessage(matchId, userId, text, req, res) {
  // Apply rate limit middleware logic inline
  const { isRateLimited, recordMessage } = require('../middleware/rateLimiter');

  if (isRateLimited(userId)) {
    return res.status(429).json({ error: 'Rate limit exceeded. Max 5 messages per 10 seconds.' });
  }
  recordMessage(userId);

  const allowed = await moderateChat(text);

  const user = await User.findById(userId).select('name').lean();
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  const message = new ChatMessage({
    matchId,
    userId,
    userName: user.name,
    text,
    moderated: allowed,
    createdAt: new Date(),
  });

  await message.save();

  if (allowed) {
    broadcastChat(matchId, {
      id: message._id,
      userId: message.userId,
      userName: message.userName,
      text: message.text,
      createdAt: message.createdAt,
    });
  }

  return { success: true, moderated: allowed };
}

module.exports = { sendMessage };