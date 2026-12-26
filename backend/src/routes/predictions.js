const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { submitPrediction, getMyPredictions } = require('../services/predictionService');

// Submit prediction
router.post('/:id/predictions', authenticate, async (req, res) => {
  if (req.user.role !== 'FAN') {
    return res.status(403).json({ error: 'Fan access required' });
  }
  try {
    const { innings, over, bucket } = req.body;
    const result = await submitPrediction(req.params.id, req.user._id.toString(), { innings, over, bucket });
    res.json(result);
  } catch (err) {
    res.status(422).json({ error: err.message });
  }
});

// Get my predictions for an over
router.get('/:id/predictions', authenticate, async (req, res) => {
  try {
    const { innings, over } = req.query;
    const predictions = await getMyPredictions(
      req.params.id,
      req.user._id.toString(),
      parseInt(innings),
      parseInt(over)
    );
    res.json(predictions);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch predictions' });
  }
});

module.exports = router;
