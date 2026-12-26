const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const Match = require('../models/Match');
const { getProvider, startMatchPolling } = require('../services/liveDataService');

function handleProviderError(res, err) {
  if (err.code === 'LIVE_PROVIDER_NOT_CONFIGURED') {
    return res.status(503).json({
      error: 'Live cricket data is not configured. Set SPORTMONKS_API_TOKEN in backend/.env.',
    });
  }

  console.error('Live cricket provider request failed:', err.message);
  return res.status(502).json({ error: 'Live cricket data is temporarily unavailable.' });
}

router.get('/matches', authenticate, async (req, res) => {
  try {
    const provider = getProvider('cricapi');
    const [matches, upcomingMatches] = await Promise.all([
      provider.getLiveMatches(),
      provider.getUpcomingMatches(),
    ]);
    res.json({ matches, upcomingMatches });
  } catch (err) {
    handleProviderError(res, err);
  }
});

router.post('/matches/select', authenticate, async (req, res) => {
  const fixtureId = String(req.body?.fixtureId || '').trim();
  if (!fixtureId) {
    return res.status(422).json({ error: 'A valid live fixture ID is required.' });
  }

  try {
    const provider = getProvider('cricapi');
    const fixture = await provider.getFixture(fixtureId);
    if (!fixture) {
      return res.status(404).json({ error: 'Fixture not found from provider.' });
    }
    const liveMatch = provider.normalizeMatch(fixture);

    const match = await Match.findByIdAndUpdate(
      liveMatch.id || fixtureId,
      {
        $set: {
          name: liveMatch.name,
          status: liveMatch.status || 'LIVE',
          dataSource: provider.getName(),
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    await startMatchPolling(match._id, provider, fixture);
    res.json({ matchId: String(match._id), match: liveMatch });
  } catch (err) {
    handleProviderError(res, err);
  }
});

module.exports = router;
