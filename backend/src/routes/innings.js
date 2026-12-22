const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { generateInningsSummary } = require('../services/aiService');
const Ball = require('../models/Ball');

router.post('/:id/innings-summary', authenticate, async (req, res) => {
  try {
    const balls = await Ball.find({ matchId: req.params.id }).sort({ seq: 1 }).lean();
    const summary = await generateInningsSummary(balls);
    res.json({ summary });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate summary' });
  }
});

module.exports = router;