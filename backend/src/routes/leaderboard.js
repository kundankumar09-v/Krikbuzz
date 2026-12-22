const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { getLeaderboard } = require('../services/predictionService');

router.get('/:id/leaderboard', authenticate, async (req, res) => {
  try {
    const leaderboard = await getLeaderboard(req.params.id);
    res.json(leaderboard);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch leaderboard' });
  }
});

module.exports = router;