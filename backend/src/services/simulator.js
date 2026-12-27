const mongoose = require('mongoose');
const Ball = require('../models/Ball');
const Match = require('../models/Match');
const MatchCounter = require('../models/MatchCounter');
const { scoreOver } = require('./predictionService');

let demoInterval = null;
let simulationInProgress = false;
let demoState = { matchId: 'demo', innings: 1, over: 1, legalBallsInOver: 0, initialized: false };

const batsmen = ['V. Kohli', 'R. Sharma', 'S. Gill', 'S. Yadav', 'H. Pandya'];
const bowlers = ['J. Bumrah', 'M. Siraj', 'K. Yadav', 'A. Patel', 'S. Thakur'];

const ALLOWED_SIMULATE_MATCHES = ['demo', 'test-simulate'];

async function initMatchForSimulation(matchId) {
  let match = await Match.findById(matchId);

  if (!match) {
    match = new Match({
      _id: matchId,
      name: matchId === 'demo' ? 'Krikbuzz Demo Match' : `Simulated Match - ${matchId}`,
      status: 'LIVE',
      currentInnings: 1,
      currentOver: 1,
      lockedOvers: [],
      dataSource: 'simulator',
    });
    try {
      await match.save();
    } catch (err) {
      if (err.code !== 11000) throw err;
      match = await Match.findById(matchId);
    }
  } else if (match.dataSource !== 'simulator') {
    if (!ALLOWED_SIMULATE_MATCHES.includes(matchId)) {
      return false;
    }
    match.dataSource = 'simulator';
    match.status = 'LIVE';
    if (matchId === 'demo') match.name = 'Krikbuzz Demo Match';
    await match.save();
  } else if (match.status !== 'LIVE') {
    match.status = 'LIVE';
    await match.save();
  }

  const lastBall = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
  if (lastBall) {
    demoState.innings = lastBall.innings;
    demoState.over = lastBall.over;
    const legalBalls = await Ball.countDocuments({
      matchId,
      innings: demoState.innings,
      over: demoState.over,
      isLegal: true,
    });
    if (legalBalls >= 6) {
      demoState.legalBallsInOver = 0;
      demoState.over += 1;
      if (demoState.over > 20) {
        if (demoState.innings === 1) {
          demoState.innings = 2;
          demoState.over = 1;
        } else {
          demoState.innings = 1;
          demoState.over = 1;
        }
      }
    } else {
      demoState.legalBallsInOver = legalBalls;
    }

    if (match.currentInnings !== demoState.innings || match.currentOver !== demoState.over) {
      match.currentInnings = demoState.innings;
      match.currentOver = demoState.over;
      await match.save();
    }

    await MatchCounter.findOneAndUpdate(
      { matchId },
      { $max: { seq: lastBall.seq } },
      { upsert: true }
    );
  } else {
    demoState.innings = match.currentInnings || 1;
    demoState.over = match.currentOver || 1;
    demoState.legalBallsInOver = 0;

    await MatchCounter.findOneAndUpdate(
      { matchId },
      { $setOnInsert: { seq: 0 } },
      { upsert: true }
    );
  }

  demoState.matchId = matchId;
  demoState.initialized = true;
  return true;
}

async function processDelivery(ballData) {
  const { matchId, innings, over, ballNumber, isLegal, finalRuns, wicket, batsman, bowler, nonStriker } = ballData;

  const seq = await MatchCounter.findOneAndUpdate(
    { matchId },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  ).lean();

  const ballDoc = new Ball({
    matchId,
    innings,
    over,
    ballNumber,
    isLegal,
    runs: finalRuns,
    wicket,
    batsman,
    bowler,
    nonStriker,
    seq: seq.seq,
  });
  await ballDoc.save();

  // Safe on serverless where WebSocket/Redis may not be active
  try {
    const { broadcastBall } = require('./wsService');
    broadcastBall({
      matchId,
      innings,
      over,
      ballNumber,
      isLegal,
      runs: finalRuns,
      wicket,
      batsman,
      bowler,
      nonStriker,
      seq: seq.seq,
    });
  } catch {}

  try {
    const { generateBallCommentary } = require('./aiService');
    Promise.resolve(
      generateBallCommentary({
        matchId,
        innings,
        over,
        ballNumber,
        isLegal,
        runs: finalRuns,
        wicket,
        batsman,
        bowler,
      })
    ).catch(() => {});
  } catch {}

  if (wicket) {
    try {
      const { publish } = require('./pubsub');
      await publish(`krikbuzz:wicket:${matchId}`, {
        matchId,
        innings,
        over,
        ballNumber,
        batsman,
        bowler,
        runs: finalRuns,
      });
    } catch {}
  }

  return { ball: ballDoc, seq: seq.seq };
}

async function simulateMatch(matchId, options = {}) {
  const { forceSync = false } = options;

  if (!ALLOWED_SIMULATE_MATCHES.includes(matchId)) {
    const err = new Error(`Match ${matchId} cannot be simulated - only allowed matches: ${ALLOWED_SIMULATE_MATCHES.join(', ')}`);
    err.code = 'INVALID_MATCH';
    throw err;
  }

  if (simulationInProgress) {
    const err = new Error('A simulator delivery is already being persisted');
    err.code = 'SIMULATION_BUSY';
    throw err;
  }

  let innings;
  let over;
  let legalBallsInOver;

  simulationInProgress = true;
  try {
    if (forceSync || !demoState.initialized || demoState.matchId !== matchId) {
      const initialized = await initMatchForSimulation(matchId);
      if (!initialized) {
        throw new Error(`Cannot initialize simulation for match ${matchId}`);
      }
    }

    innings = demoState.innings;
    over = demoState.over;
    legalBallsInOver = demoState.legalBallsInOver;

    if (over > 20) {
      if (innings === 1) {
        innings = 2;
        over = 1;
        legalBallsInOver = 0;
      } else {
        innings = 1;
        over = 1;
        legalBallsInOver = 0;
        await Match.findByIdAndUpdate(matchId, {
          currentInnings: 1,
          currentOver: 1,
          lockedOvers: [],
          status: 'LIVE',
        });
      }
    }

    const random = () => Math.floor(Math.random() * 100);
    const r = Math.random() * 100;
    const runs = r < 32 ? 0 : r < 68 ? 1 : r < 80 ? 2 : r < 83 ? 3 : r < 94 ? 4 : 6;
    const wicket = random() < 5;
    const isLegal = random() >= 10;
    const finalRuns = isLegal ? runs : runs + 1;

    const ballNumber = isLegal ? legalBallsInOver + 1 : legalBallsInOver;
    const batsman = batsmen[Math.floor(Math.random() * batsmen.length)];
    const bowler = bowlers[Math.floor(Math.random() * bowlers.length)];
    const nonStriker = batsmen[Math.floor(Math.random() * batsmen.length)];

    await processDelivery({
      matchId,
      innings,
      over,
      ballNumber,
      isLegal,
      finalRuns,
      wicket,
      batsman,
      bowler,
      nonStriker,
    });

    if (isLegal) {
      legalBallsInOver += 1;
    }

    const currentOverKey = `${innings}-${over}`;
    await Match.findByIdAndUpdate(matchId, {
      $addToSet: { lockedOvers: currentOverKey },
      $set: { currentInnings: innings, currentOver: over },
    });

    if (legalBallsInOver >= 6) {
      const overBalls = await Ball.find({ matchId, innings, over }).lean();
      const totalRuns = overBalls.reduce((sum, b) => sum + (b.runs || 0), 0);

      await scoreOver(matchId, innings, over, totalRuns);

      legalBallsInOver = 0;
      over += 1;

      if (over > 20) {
        if (innings === 1) {
          innings = 2;
          over = 1;
        } else {
          innings = 1;
          over = 1;
          await Match.findByIdAndUpdate(matchId, { lockedOvers: [] });
        }
      }

      await Match.findByIdAndUpdate(matchId, {
        $set: { currentInnings: innings, currentOver: over },
      });
    }

    demoState.innings = innings;
    demoState.over = over;
    demoState.legalBallsInOver = legalBallsInOver;
  } finally {
    simulationInProgress = false;
  }

  return { matchId, innings, over };
}

/**
 * Serverless-safe demo updater: ensures the demo match exists and adds
 * at most one ball every minIntervalMs across all tabs/containers.
 */
async function tickDemoIfDue(matchId = 'demo', minIntervalMs = 5000) {
  if (!ALLOWED_SIMULATE_MATCHES.includes(matchId)) return null;
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return null;

  const existingMatch = await Match.findById(matchId).lean();
  if (!existingMatch || existingMatch.dataSource !== 'simulator') {
    const ok = await initMatchForSimulation(matchId);
    if (!ok) return null;
  }

  const col = mongoose.connection.db.collection('api_cache');
  const gateId = `demo_tick_${matchId}`;
  const now = Date.now();

  const updateRes = await col.updateOne(
    {
      _id: gateId,
      $or: [
        { lastTickAt: { $exists: false } },
        { lastTickAt: { $lte: now - minIntervalMs } },
      ],
    },
    { $set: { lastTickAt: now } }
  );

  let acquired = updateRes.modifiedCount === 1;
  if (!acquired) {
    const existingGate = await col.findOne({ _id: gateId });
    if (!existingGate) {
      try {
        await col.insertOne({ _id: gateId, lastTickAt: now });
        acquired = true;
      } catch {
        acquired = false;
      }
    }
  }

  if (!acquired) return null;

  try {
    return await simulateMatch(matchId, { forceSync: true });
  } catch (err) {
    if (err.code !== 'SIMULATION_BUSY') {
      console.error('Lazy demo tick failed:', err.message);
    }
    return null;
  }
}

async function initializeDemoForStartup(matchId = 'demo') {
  const initialized = await initMatchForSimulation(matchId);
  if (initialized) {
    console.log(`Simulator initialized for match ${matchId}`);
  }
  return initialized;
}

async function startSimulator(matchId = 'demo', options = {}) {
  stopSimulator();

  let redisAvailable = false;
  try {
    const redis = require('ioredis');
    const client = new redis(process.env.REDIS_URL || 'redis://localhost:6379', {
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      retryStrategy: (attempt) => Math.min(attempt * 250, 5000),
    });
    client.on('ready', () => { redisAvailable = true; client.disconnect(); });
    client.on('error', () => { redisAvailable = false; client.disconnect(); });
    client.on('close', () => { redisAvailable = false; client.disconnect(); });
  } catch {
    redisAvailable = false;
  }

  const configuredInterval = Number(options.intervalMs)
    || parseInt(process.env.SIMULATOR_INTERVAL_MS, 10)
    || 3000;
  const intervalMs = Math.max(1, Math.min(configuredInterval, 3000));

  const initialized = await initMatchForSimulation(matchId);
  if (!initialized) throw new Error(`Cannot initialize simulation for match ${matchId}`);

  if (redisAvailable) {
    await startSimulatorWithRedisLock(matchId, intervalMs);
  } else {
    await startSimulatorSingleInstance(matchId, intervalMs);
  }

  return { matchId, intervalMs, redisAvailable };
}

async function startSimulatorWithRedisLock(matchId, intervalMs) {
  const REDIS_LOCK_KEY = `simulator:lock:${matchId}`;
  const LOCK_TTL = 5000;
  const RENEWAL_INTERVAL = 2000;
  const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

  const acquired = await acquireLock(REDIS_URL, REDIS_LOCK_KEY, LOCK_TTL);
  if (!acquired) {
    console.log(`Simulator for match ${matchId} another instance holds the lock - waiting`);
    await waitForLockRelease(REDIS_URL, REDIS_LOCK_KEY, LOCK_TTL);
    await acquireLock(REDIS_URL, REDIS_LOCK_KEY, LOCK_TTL);
  }

  console.log(`Simulator acquired distributed lock for match ${matchId}`);

  let simulationQueue = Promise.resolve();
  demoInterval = setInterval(() => {
    simulationQueue = simulationQueue.then(() => simulateMatchWithLock(matchId)).catch((err) => {
      if (err.code !== 'INVALID_MATCH' && err.code !== 'SIMULATION_BUSY') {
        console.error('Simulation error:', err);
      }
    });
  }, intervalMs);

  const lockRenewalTimer = setInterval(async () => {
    await renewLock(REDIS_URL, REDIS_LOCK_KEY, LOCK_TTL);
  }, RENEWAL_INTERVAL);

  const originalExit = process.exit;
  process.exit = (code) => {
    try { releaseLock(REDIS_URL, REDIS_LOCK_KEY); } catch {}
    clearInterval(lockRenewalTimer);
    originalExit(code);
  };

  console.log(`Ball simulator started for match ${matchId} (redis-locked): 1 ball every ${intervalMs}ms`);
}

async function startSimulatorSingleInstance(matchId, intervalMs) {
  let simulationQueue = Promise.resolve();
  demoInterval = setInterval(() => {
    simulationQueue = simulationQueue.then(() => simulateMatch(matchId)).catch((err) => {
      if (err.code !== 'INVALID_MATCH' && err.code !== 'SIMULATION_BUSY') {
        console.error('Simulation error:', err);
      }
    });
  }, intervalMs);
  console.log(`Ball simulator started for match ${matchId} (single-instance fallback): 1 ball every ${intervalMs}ms`);
}

async function acquireLock(redisUrl, lockKey, ttl) {
  const redis = new (require('ioredis'))(redisUrl);
  try {
    const result = await redis.set(lockKey, '1', 'NX', 'EX', ttl);
    return result === 'OK';
  } catch (err) {
    console.error('Lock acquisition error:', err);
    return false;
  } finally {
    redis.disconnect();
  }
}

async function waitForLockRelease(redisUrl, lockKey) {
  const redis = new (require('ioredis'))(redisUrl);
  try {
    while (true) {
      const result = await redis.get(lockKey);
      if (result === null) return;
      await new Promise((r) => setTimeout(r, 100));
    }
  } catch (err) {
    console.error('Wait for lock error:', err);
  } finally {
    redis.disconnect();
  }
}

async function renewLock(redisUrl, lockKey, ttl) {
  const redis = new (require('ioredis'))(redisUrl);
  try {
    await redis.expire(lockKey, ttl);
  } catch (err) {
    console.error('Lock renewal error:', err);
  } finally {
    redis.disconnect();
  }
}

async function releaseLock(redisUrl, lockKey) {
  const redis = new (require('ioredis'))(redisUrl);
  try {
    await redis.del(lockKey);
  } catch (err) {
    console.error('Lock release error:', err);
  } finally {
    redis.disconnect();
  }
}

async function simulateMatchWithLock(matchId) {
  const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
  const lockKey = `simulator:lock:${matchId}`;
  const acquired = await acquireLock(REDIS_URL, lockKey, 5000);
  if (!acquired) {
    throw new Error('SIMULATION_BUSY - another instance is simulating');
  }
  return simulateMatch(matchId);
}

function stopSimulator() {
  if (demoInterval) {
    clearInterval(demoInterval);
    demoInterval = null;
  }
}

async function triggerSimulation(matchId = 'demo') {
  return simulateMatch(matchId);
}

module.exports = {
  startSimulator,
  stopSimulator,
  triggerSimulation,
  simulateMatch,
  tickDemoIfDue,
  initMatchForSimulation,
  initializeDemoForStartup,
  initDemoMatch: initMatchForSimulation,
  ALLOWED_SIMULATE_MATCHES,
};
