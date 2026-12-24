const ChatMessage = require('../models/ChatMessage');
const User = require('../models/User');
const { moderateChat } = require('./aiService');
const { broadcastChat } = require('./wsService');
const { isRateLimited, recordMessage } = require('../middleware/rateLimiter');

async function getMessages(matchId, limit = 50) {
  const messages = await ChatMessage.find({ matchId, moderated: true })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  return messages.reverse().map((m) => ({
    id: m._id,
    userId: m.userId,
    userName: m.userName,
    text: m.text,
    createdAt: m.createdAt,
  }));
}

async function sendMessage(matchId, userId, text) {
  const cleanText = typeof text === 'string' ? text.trim() : '';
  if (!cleanText) {
    return { status: 400, body: { error: 'Message text is required' } };
  }

  if (cleanText.length > 500) {
    return { status: 400, body: { error: 'Message must be 500 characters or fewer' } };
  }

  if (isRateLimited(userId)) {
    return { status: 429, body: { error: 'Rate limit exceeded. Max 5 messages per 10 seconds.' } };
  }
  recordMessage(userId);

  const user = await User.findById(userId).select('name').lean();
  if (!user) {
    return { status: 404, body: { error: 'User not found' } };
  }

  const allowed = await moderateChat(cleanText);

  const message = new ChatMessage({
    matchId,
    userId,
    userName: user.name,
    text: cleanText,
    moderated: allowed,
    createdAt: new Date(),
  });

  await message.save();

  if (!allowed) {
    return {
      status: 422,
      body: {
        error: 'Message blocked by AI moderation (abuse detected)',
        moderated: false,
      },
    };
  }

  const dto = {
    id: message._id,
    userId: message.userId,
    userName: message.userName,
    text: message.text,
    createdAt: message.createdAt,
  };

  broadcastChat(matchId, dto);

  return { status: 200, body: { success: true, moderated: true, message: dto } };
}

module.exports = { getMessages, sendMessage };
