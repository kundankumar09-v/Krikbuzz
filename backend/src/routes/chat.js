const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { sendMessage } = require('../services/chatService');

router.post('/:id/chat', authenticate, async (req, res) => {
  try {
    const { text } = req.body;
    const result = await sendMessage(req.params.id, req.user._id.toString(), text, req, res);
    if (result) res.json(result);
  } catch (err) {
    console.error('Chat error:', err);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

module.exports = router;