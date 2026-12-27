const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const Match = require('../models/Match');
const { tickDemoIfDue } = require('../services/simulator');

// List matches
router.get('/', authenticate, async (req, res) => {
  try {
    const matches = await Match.find().lean();
    res.json(matches);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch matches' });
  }
});

// Get match
router.get('/:id', authenticate, async (req, res) => {
  try {
    if (req.params.id === 'demo') {
      await tickDemoIfDue('demo');
    }
    const match = await Match.findById(req.params.id).lean();
    if (!match) return res.status(404).json({ error: 'Match not found' });
    res.json(match);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch match' });
  }
});

module.exports = router;
