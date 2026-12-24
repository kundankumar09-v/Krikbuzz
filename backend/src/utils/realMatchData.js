/**
 * Real match data adapter.
 *
 * Pluggable source for real cricket match data. By default it can fetch from
 * a public cricket API (e.g. Cricbuzz / ESPN Cricinfo style) and normalize it
 * into Krikbuzz ball records. You can swap `fetchRawMatch` for any provider.
 *
 * Usage:
 *   const { fetchAndNormalize } = require('./realMatchData')
 *   const balls = await fetchAndNormalize({ matchId: 'real-match-123' })
 */

const axios = require('axios')

// Override with your real cricket API endpoint & key
const REAL_API_BASE = process.env.REAL_CRICKET_API_BASE || ''
const REAL_API_KEY = process.env.REAL_CRICKET_API_KEY || ''

/**
 * Fetch raw match data from a provider. Replace this implementation with your
 * chosen provider's contract (Cricbuzz, ESPN, SportMonks, etc.).
 */
async function fetchRawMatch(options = {}) {
  const { externalMatchId } = options

  if (!REAL_API_BASE) {
    throw new Error('REAL_CRICKET_API_BASE is not configured')
  }

  // Example provider call — adjust path/headers to your API
  const response = await axios.get(`${REAL_API_BASE}/matches/${externalMatchId}`, {
    headers: REAL_API_KEY ? { Authorization: `Bearer ${REAL_API_KEY}` } : {},
    timeout: 10000,
  })

  return response.data || {}
}

/**
 * Normalize a provider's ball object into Krikbuzz's ball schema.
 * Adjust the field mapping to match your provider's response shape.
 */
function normalizeBall(rawBall, seq, matchId) {
  return {
    matchId,
    seq,
    innings: rawBall.innings || 1,
    over: rawBall.over || 1,
    ballNumber: rawBall.ballNumber || 1,
    isLegal: rawBall.isLegal !== undefined ? rawBall.isLegal : true,
    runs: rawBall.runs || 0,
    wicket: rawBall.wicket || false,
    batsman: rawBall.batsman || 'Unknown',
    bowler: rawBall.bowler || 'Unknown',
    nonStriker: rawBall.nonStriker || 'Unknown',
    createdAt: rawBall.timestamp || new Date().toISOString(),
  }
}

/**
 * Fetch raw match data and normalize every delivery into Krikbuzz ball records,
 * sorted by sequence, with monotonically increasing seq numbers.
 */
async function fetchAndNormalize(options = {}) {
  const { matchId = 'demo', externalMatchId } = options

  const raw = await fetchRawMatch({ externalMatchId, ...options })
  const deliveries = raw.balls || raw.deliveries || raw.innings?.flatMap((i) => i.balls) || []

  return deliveries.map((rawBall, index) => normalizeBall(rawBall, index + 1, matchId))
}

module.exports = {
  fetchRawMatch,
  normalizeBall,
  fetchAndNormalize,
}
