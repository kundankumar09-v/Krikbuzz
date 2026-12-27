const Ball = require('../models/Ball');
const Match = require('../models/Match');
const { saveBall } = require('./ballService');
const MatchCounter = require('../models/MatchCounter');
const MockProvider = require('../providers/mockProvider');
const SportmonksProvider = require('../providers/sportmonksProvider');

const CricApiProvider = require('../providers/cricketDataProvider');

// Global interval handles
let pollingIntervals = new Map(); // matchId -> intervalId
let isPaused = false;

/**
 * Get the appropriate provider based on configuration
 * @param {string} providerName - 'simulator', 'mock', or provider name
 * @returns {CricketDataProvider|null}
 */
function getProvider(providerName) {
  if (!providerName || providerName === 'simulator') {
    return null; // Simulator handles its own ball generation
  }

  // Currently only mock provider is implemented
  // Add real providers here:
  // if (providerName === 'cricketdata') return new CricketDataProvider(config);
  if (providerName === 'mock') {
    return new MockProvider({
      apiKey: process.env.CRICKET_API_KEY,
      baseUrl: process.env.CRICKET_API_URL,
      pollIntervalMs: parseInt(process.env.CRICKET_POLL_INTERVAL_MS, 10) || 3000,
    });
  }

  if (providerName === 'sportmonks') {
    return new SportmonksProvider();
  }

  if (providerName === 'cricapi') {
    return new CricApiProvider();
  }

  return null;
}

/**
 * Check if a ball with the same providerEventId already exists
 * @param {string} matchId
 * @param {string} provider
 * @param {string} providerEventId
 * @returns {Promise<boolean>}
 */
async function ballExists(matchId, provider, providerEventId) {
  if (!providerEventId) return false;
  const existing = await Ball.findOne({ matchId, provider, providerEventId });
  return !!existing;
}

/**
 * Process a single delivery from a provider
 * @param {string} matchId
 * @param {object} delivery
 * @param {string} provider
 * @returns {Promise<object|null>} The saved ball or null if duplicate/skipped
 */
async function processDelivery(matchId, delivery, provider) {
  const providerEventId = delivery.id || delivery.eventId;

  // Skip if already exists (deduplication)
  if (await ballExists(matchId, provider, providerEventId)) {
    return null;
  }

  // Validate delivery
  if (!delivery.innings || delivery.innings < 1 || delivery.innings > 2) {
    return null;
  }

  // Normalize delivery
  const normalized = {
    matchId,
    innings: delivery.innings,
    over: delivery.over,
    ballNumber: delivery.ballNumber,
    isLegal: delivery.isLegal !== undefined ? delivery.isLegal : true,
    runs: delivery.runs || 0,
    wicket: delivery.wicket || false,
    batsman: delivery.batsman,
    bowler: delivery.bowler,
    nonStriker: delivery.nonStriker,
    provider,
    providerEventId,
    occurredAt: delivery.occurredAt ? new Date(delivery.occurredAt) : new Date(),
    rawPayload: delivery,
  };

  // Get next sequence atomically
  const seq = await MatchCounter.getNextSequence(matchId);

  // Create the ball document with the correct sequence
  const ball = new Ball({
    ...normalized,
    seq,
    createdAt: new Date(),
  });

  try {
    await ball.save();

    // Broadcast through WebSocket
    const ballDto = {
      seq: ball.seq,
      innings: ball.innings,
      over: ball.over,
      ballNumber: ball.ballNumber,
      isLegal: ball.isLegal,
      runs: ball.runs,
      wicket: ball.wicket,
      batsman: ball.batsman,
      bowler: ball.bowler,
      commentary: ball.commentary,
      createdAt: ball.createdAt,
    };

    const { broadcastBall, broadcastCommentary, broadcastWicket } = require('./wsService');
    broadcastBall(matchId, ballDto);

    if (ballDto.wicket) {
      broadcastWicket(matchId, ballDto);
    }

    return ball;
  } catch (err) {
    console.error('Delivery processing error:', err);
    return null;
  }
}

/**
 * Poll for new deliveries from provider for a match
 * @param {string} matchId
 * @param {object} provider
 */
async function pollMatch(matchId, provider, initialFixture = null) {
  try {
    // Mark match as active
    // Get current cursor
    const match = await Match.findById(matchId).lean();
    if (!match) throw new Error(`Match ${matchId} was not found`);

    // Poll for deliveries
    const { deliveries, cursor, match: providerMatch } = await provider.pollDeliveries(
      matchId,
      match.providerCursor,
      initialFixture
    );

    // Process each delivery
    for (const delivery of deliveries) {
      const result = await processDelivery(matchId, delivery, provider.getName());
      if (result) {
        // Update cursor after successful processing
        if (delivery.id || delivery.eventId) {
          await Match.findByIdAndUpdate(matchId, { providerCursor: delivery.eventId || delivery.id });
        }
      }
    }

    const latestBall = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
    const matchUpdate = {
      dataSource: provider.getName(),
      providerStatus: providerMatch?.status === 'COMPLETED' ? 'stopped' : 'active',
      providerLastFetched: new Date(),
      providerCursor: cursor || match.providerCursor,
    };
    if (providerMatch?.name) matchUpdate.name = providerMatch.name;
    if (providerMatch?.status) matchUpdate.status = providerMatch.status;
    if (providerMatch?.scorecard) {
      matchUpdate.providerScorecard = providerMatch.scorecard;
      matchUpdate.currentInnings = providerMatch.scorecard.currentInnings;
      matchUpdate.currentOver = providerMatch.scorecard.currentOver;
    }
    if (latestBall) {
      if (!providerMatch?.scorecard) {
        matchUpdate.currentInnings = latestBall.innings;
        matchUpdate.currentOver = latestBall.over;
      }
    }
    const update = { $set: matchUpdate };
    if (providerMatch?.scorecard?.ballsInCurrentOver > 0) {
      update.$addToSet = {
        lockedOvers: `${providerMatch.scorecard.currentInnings}-${providerMatch.scorecard.currentOver}`,
      };
    }
    await Match.findByIdAndUpdate(matchId, update);

    if (providerMatch?.status === 'COMPLETED') stopMatchPolling(matchId);
  } catch (err) {
    console.error(`Poll error for match ${matchId}:`, err.message);

    // Mark match as delayed on errors
    await Match.findByIdAndUpdate(matchId, {
      providerStatus: 'lagging',
    });
  }
}

/**
 * Start live data polling for a match
 * @param {string} matchId
 * @param {string} providerName
 */
async function startMatchPolling(matchId, providerName, initialFixture = null) {
  if (pollingIntervals.has(matchId)) {
    stopMatchPolling(matchId);
  }

  const provider = typeof providerName === 'string' ? getProvider(providerName) : providerName;
  if (!provider) {
    console.warn(`No provider configured for ${providerName}, using simulator`);
    return;
  }

  const interval = parseInt(process.env.LIVE_DATA_POLL_INTERVAL_MS, 10)
    || provider.pollIntervalMs
    || parseInt(process.env.CRICKET_POLL_INTERVAL_MS, 10)
    || 15000;

  await pollMatch(matchId, provider, initialFixture);
  const match = await Match.findById(matchId).select('status').lean();
  if (!match || match.status === 'COMPLETED') return;

  const intervalId = setInterval(() => {
    if (!isPaused) {
      pollMatch(matchId, provider).catch(console.error);
    }
  }, interval);

  pollingIntervals.set(matchId, intervalId);
  console.log(`Started live data polling for ${matchId} via ${provider.getName()}`);
}

/**
 * Stop live data polling for a match
 * @param {string} matchId
 */
function stopMatchPolling(matchId) {
  const intervalId = pollingIntervals.get(matchId);
  if (intervalId) {
    clearInterval(intervalId);
    pollingIntervals.delete(matchId);
    console.log(`Stopped live data polling for ${matchId}`);
  }
}

/**
 * Stop all polling intervals
 */
function stopAllPolling() {
  for (const intervalId of pollingIntervals.values()) {
    clearInterval(intervalId);
  }
  pollingIntervals.clear();
}

/**
 * Pause all polling (for maintenance, etc.)
 */
function pausePolling() {
  isPaused = true;
}

/**
 * Resume paused polling
 */
function resumePolling() {
  isPaused = false;
}

module.exports = {
  startMatchPolling,
  stopMatchPolling,
  stopAllPolling,
  pausePolling,
  resumePolling,
  processDelivery,
  ballExists,
  getProvider,
  pollMatch,
};