const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { getMessages, sendMessage } = require('../services/chatService');

router.get('/:id/chat', authenticate, async (req, res) => {
  try {
    const messages = await getMessages(req.params.id);
    res.json({ messages });
  } catch (err) {
    console.error('Chat fetch error:', err);
    res.status(500).json({ error: 'Failed to fetch chat messages' });
  }
});

router.post('/:id/chat', authenticate, async (req, res) => {
  try {
    const { text } = req.body;
    const result = await sendMessage(req.params.id, req.user._id.toString(), text);
    res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Chat error:', err);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

module.exports = router;
