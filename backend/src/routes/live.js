const express = require('express');
const axios = require('axios');
const mongoose = require('mongoose');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const Match = require('../models/Match');
const { getProvider, startMatchPolling } = require('../services/liveDataService');

const RAPIDAPI_HOST = process.env.RAPIDAPI_HOST || 'cricket-live-line1.p.rapidapi.com';
const CACHE_TTL_MS = Number(process.env.RAPIDAPI_CACHE_TTL_MS) || 5 * 60 * 1000;
const RATE_LIMIT_COOLDOWN_MS = 30 * 60 * 1000;
const CACHE_DOC_ID = 'rapidapi_home';

function getRapidApiKey() {
  return process.env.RAPIDAPI_KEY || process.env['X-RapidAPI-Key'] || '';
}

function getCacheCollection() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return null;
  }
  return mongoose.connection.db.collection('api_cache');
}

function mapRapidStatus(matchStatus, resultText = '') {
  const raw = String(matchStatus || '').trim().toLowerCase();
  if (['finished', 'completed', 'complete', 'result', 'ended', 'abandoned'].includes(raw)) {
    return 'COMPLETED';
  }
  if (raw === 'live') {
    if (/\bwon by\b|\bmatch tied\b|\bmatch drawn\b|\bno result\b|\babandoned\b|\bmatch ended\b/i.test(resultText)) {
      return 'COMPLETED';
    }
    return 'LIVE';
  }
  return 'UPCOMING';
}

function normalizeRapidMatch(m) {
  const scoreA = m.team_a_scores
    ? `${m.team_a_short || m.team_a} ${m.team_a_scores}${m.team_a_over ? ` (${m.team_a_over})` : ''}`
    : '';
  const scoreB = m.team_b_scores
    ? `${m.team_b_short || m.team_b} ${m.team_b_scores}${m.team_b_over ? ` (${m.team_b_over})` : ''}`
    : '';
  const score = [scoreA, scoreB].filter(Boolean).join(' • ');
  const resultText = String(m.result || '').trim();

  return {
    id: String(m.match_id),
    name: `${m.team_a} vs ${m.team_b}`,
    status: mapRapidStatus(m.match_status, resultText),
    matchType: m.match_type || '',
    series: m.series || '',
    venue: m.venue || '',
    score,
    statusText: resultText || m.toss || m.matchs || '',
    startingAt: m.date_time || '',
  };
}

async function loadSavedMatchesFromDb() {
  const docs = await Match.find({ _id: { $ne: 'demo' }, dataSource: 'rapidapi' })
    .sort({ providerLastFetched: -1 })
    .limit(10)
    .lean();

  return docs.map((d) => ({
    id: String(d._id),
    name: d.name || 'Saved Match',
    status: d.status || 'COMPLETED',
    matchType: d.matchType || '',
    series: '',
    venue: '',
    score: d.score || '',
    statusText: d.statusText || '',
    startingAt: '',
  }));
}

async function fetchRapidHome() {
  const col = getCacheCollection();
  const now = Date.now();
  let cached = null;

  if (col) {
    cached = await col.findOne({ _id: CACHE_DOC_ID });
    if (cached?.items?.length && now - Number(cached.fetchedAt || 0) < CACHE_TTL_MS) {
      return { items: cached.items, fromCache: true, rateLimited: false };
    }
    if (cached?.cooldownUntil && now < Number(cached.cooldownUntil)) {
      return {
        items: Array.isArray(cached.items) ? cached.items : [],
        fromCache: true,
        rateLimited: true,
      };
    }
  }

  try {
    const apiKey = getRapidApiKey();
    const res = await axios.get(`https://${RAPIDAPI_HOST}/home`, {
      headers: {
        'x-rapidapi-key': apiKey,
        'x-rapidapi-host': RAPIDAPI_HOST,
      },
      timeout: 12000,
    });
    const isList = Array.isArray(res.data?.data);
    const items = isList ? res.data.data : [];

    if (items.length > 0 && col) {
      await col.updateOne(
        { _id: CACHE_DOC_ID },
        { $set: { items, fetchedAt: now, cooldownUntil: 0 } },
        { upsert: true }
      );
    } else if (!isList && cached?.items?.length) {
      return { items: cached.items, fromCache: true, rateLimited: false };
    }

    return { items, fromCache: false, rateLimited: false };
  } catch (err) {
    const status = err.response?.status;
    if (status === 429) {
      if (col) {
        await col.updateOne(
          { _id: CACHE_DOC_ID },
          { $set: { cooldownUntil: now + RATE_LIMIT_COOLDOWN_MS } },
          { upsert: true }
        );
      }
      console.warn('RapidAPI limit hit (429); serving cached/saved matches for 30m.');
      return {
        items: Array.isArray(cached?.items) ? cached.items : [],
        fromCache: true,
        rateLimited: true,
      };
    }

    if (cached?.items?.length) {
      console.warn(`RapidAPI failed (${status || err.message}); serving stale cache.`);
      return { items: cached.items, fromCache: true, rateLimited: false };
    }
    throw err;
  }
}

function parseRapidScore(found, liveMatch) {
  const currentInnings = parseInt(found.current_inning, 10) || 1;
  const inningKey = String(currentInnings);

  const isScoreObj = (v) => v && typeof v === 'object' && 'score' in v;
  const currentInningScores = [
    found.team_b_score?.[inningKey],
    found.team_a_score?.[inningKey],
  ].filter(isScoreObj);
  const allScores = [
    ...Object.values(found.team_b_score || {}),
    ...Object.values(found.team_a_score || {}),
  ].filter(isScoreObj);

  const activeScore =
    currentInningScores.find((v) => Number(v.score) > 0 || Number(v.wicket) > 0 || Number(v.ball) > 0) ||
    currentInningScores[0] ||
    allScores.find((v) => Number(v.score) > 0 || Number(v.wicket) > 0 || Number(v.ball) > 0) ||
    allScores[0] ||
    {};

  const teamAFallback = found.team_a_score?.[inningKey] === activeScore ? found.team_a_over : '';
  const teamBFallback = found.team_b_score?.[inningKey] === activeScore ? found.team_b_over : '';
  const rawOver =
    activeScore.over ||
    teamBFallback ||
    teamAFallback ||
    found.team_b_over ||
    found.team_a_over ||
    '0';

  const runs = Number(activeScore.score) || 0;
  const wickets = Number(activeScore.wicket) || 0;
  const oversNum = parseFloat(rawOver) || 0;
  const wholeOvers = Math.floor(oversNum);
  const partialBalls = Math.min(5, Math.max(0, Math.round((oversNum - wholeOvers) * 10)));
  const oversLegalBalls = wholeOvers * 6 + partialBalls;
  const apiBalls = Number(activeScore.ball);
  const legalBalls = Number.isFinite(apiBalls) && apiBalls >= oversLegalBalls ? apiBalls : oversLegalBalls;
  const ballsInCurrentOver = legalBalls % 6;
  const runRate = legalBalls > 0 ? Math.round((runs / (legalBalls / 6)) * 100) / 100 : 0;

  const isT20 = /t20/i.test(liveMatch.matchType);
  const isOdi = /odi/i.test(liveMatch.matchType);
  const maxOvers = isOdi ? 50 : isT20 ? 20 : null;
  const isCompleted =
    liveMatch.status === 'COMPLETED' ||
    (maxOvers !== null && currentInnings === 2 && oversNum >= maxOvers);

  const rawCurrentOver = isCompleted ? Math.max(1, wholeOvers) : wholeOvers + 1;
  const currentOver = maxOvers !== null ? Math.min(rawCurrentOver, maxOvers) : rawCurrentOver;

  return {
    currentInnings,
    currentOver,
    isCompleted,
    status: isCompleted ? 'COMPLETED' : liveMatch.status,
    providerScorecard: {
      runs,
      wickets,
      overs: oversNum,
      runRate,
      currentInnings,
      currentOver,
      ballsInCurrentOver,
      isCompleted,
      status: isCompleted ? 'COMPLETED' : liveMatch.status,
    },
  };
}

function handleProviderError(res, err) {
  if (err.code === 'LIVE_PROVIDER_NOT_CONFIGURED') {
    return res.status(503).json({
      error: 'Live cricket data is not configured. Set RAPIDAPI_KEY or SPORTMONKS_API_TOKEN in backend/.env.',
    });
  }

  console.error('Live cricket provider request failed:', err.message);
  return res.status(502).json({ error: 'Live cricket data is temporarily unavailable.' });
}

router.get('/matches', authenticate, async (req, res) => {
  try {
    if (getRapidApiKey()) {
      const { items, fromCache, rateLimited } = await fetchRapidHome();
      let normalized = items.map(normalizeRapidMatch);

      if (normalized.length === 0 && rateLimited) {
        normalized = await loadSavedMatchesFromDb();
      }

      const matches = normalized.filter((m) => m.status === 'LIVE');
      const upcomingMatches = normalized.filter((m) => m.status === 'UPCOMING');
      const completedMatches = normalized.filter((m) => m.status === 'COMPLETED');
      return res.json({ matches, upcomingMatches, completedMatches, cached: fromCache, rateLimited });
    }

    const provider = getProvider('sportmonks');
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
  if (!/^\d+$/.test(fixtureId)) {
    return res.status(422).json({ error: 'A valid live fixture ID is required.' });
  }

  try {
    if (getRapidApiKey()) {
      const { items, rateLimited } = await fetchRapidHome();
      const found = items.find((m) => String(m.match_id) === fixtureId);

      if (!found) {
        if (rateLimited) {
          const existing = await Match.findById(fixtureId).lean();
          if (existing) {
            return res.json({
              matchId: String(existing._id),
              match: {
                id: String(existing._id),
                name: existing.name,
                status: existing.status,
                matchType: existing.matchType || '',
                score: existing.score || '',
                statusText: existing.statusText || '',
              },
              cached: true,
              rateLimited: true,
            });
          }
          return res.status(429).json({ error: 'RapidAPI limit reached. Showing saved/demo data.' });
        }
        return res.status(404).json({ error: 'Fixture not found.' });
      }

      const liveMatch = normalizeRapidMatch(found);
      if (liveMatch.status !== 'LIVE') {
        return res.status(409).json({
          error:
            liveMatch.status === 'COMPLETED'
              ? 'This fixture has already ended.'
              : 'This fixture is not live yet.',
        });
      }

      const parsed = parseRapidScore(found, liveMatch);
      liveMatch.status = parsed.status;

      const match = await Match.findByIdAndUpdate(
        liveMatch.id,
        {
          $set: {
            name: liveMatch.name,
            status: parsed.status,
            matchType: liveMatch.matchType,
            dataSource: 'rapidapi',
            score: liveMatch.score,
            statusText: liveMatch.statusText,
            currentInnings: parsed.currentInnings,
            currentOver: parsed.currentOver,
            providerStatus: parsed.status,
            providerLastFetched: new Date(),
            providerScorecard: parsed.providerScorecard,
          },
        },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      );

      return res.json({ matchId: String(match._id), match: liveMatch });
    }

    const provider = getProvider('sportmonks');
    const fixture = await provider.getFixture(fixtureId);
    const liveMatch = provider.normalizeMatch(fixture);
    if (liveMatch.status !== 'LIVE') {
      return res.status(409).json({ error: 'This fixture is not live yet.' });
    }

    const match = await Match.findByIdAndUpdate(
      liveMatch.id,
      {
        $set: {
          name: liveMatch.name,
          status: liveMatch.status,
          dataSource: provider.getName(),
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    await startMatchPolling(liveMatch.id, provider, fixture);
    res.json({ matchId: String(match._id), match: liveMatch });
  } catch (err) {
    handleProviderError(res, err);
  }
});

module.exports = router;
