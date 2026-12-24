const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { triggerSimulation } = require('../services/simulator');

router.post('/:id/simulate', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Admin access required' });
    }
    await triggerSimulation();
    res.json({ status: 'simulation triggered', matchId: req.params.id });
  } catch (err) {
    res.status(500).json({ error: 'Simulation failed' });
  }
});

module.exports = router;