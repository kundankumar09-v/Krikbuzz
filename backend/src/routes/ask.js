const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { answerMatchQuestion } = require('../services/aiService');
const Ball = require('../models/Ball');
const Match = require('../models/Match');

router.post('/:id/ask', authenticate, async (req, res) => {
  try {
    const { question } = req.body;
    const match = await Match.findById(req.params.id).lean();
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const balls = await Ball.find({ matchId: req.params.id }).sort({ seq: 1 }).lean();
    const answer = await answerMatchQuestion(question, balls, match);

    res.json({ answer });
  } catch (err) {
    console.error('Ask error:', err);
    res.status(500).json({ error: 'Failed to get answer' });
  }
});

module.exports = router;