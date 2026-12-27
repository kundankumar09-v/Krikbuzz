const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { triggerSimulation, ALLOWED_SIMULATE_MATCHES } = require('../services/simulator');
const Match = require('../models/Match');

router.post('/:id/simulate', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    const matchId = req.params.id;

    // Check if match exists
    const match = await Match.findById(matchId);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    // Only allow simulation for allowed matches (demo, test)
    if (!ALLOWED_SIMULATE_MATCHES.includes(matchId)) {
      return res.status(412).json({ error: 'Simulation only allowed for demo/test matches' });
    }

    await triggerSimulation(matchId);
    res.json({ status: 'simulation triggered', matchId });
  } catch (err) {
    if (err.code === 'INVALID_MATCH') {
      return res.status(422).json({ error: err.message });
    }
    res.status(500).json({ error: 'Simulation failed' });
  }
});

module.exports = router;