const mongoose = require('mongoose');

const chatMessageSchema = new mongoose.Schema({
  matchId: { type: String, required: true, index: true },
  userId: { type: String, required: true, index: true },
  userName: { type: String, required: true },
  text: { type: String, required: true },
  moderated: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
}, { collection: 'chat_messages' });

module.exports = mongoose.model('ChatMessage', chatMessageSchema);