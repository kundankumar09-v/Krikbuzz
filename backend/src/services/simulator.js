const Ball = require('../models/Ball');
const Match = require('../models/Match');
const MatchCounter = require('../models/MatchCounter');
const { saveBall } = require('./ballService');
const { scoreOver } = require('./predictionService');
const { getNextSequence } = require('./liveDataService');

let demoInterval = null;
let demoState = { matchId: 'demo', innings: 1, over: 1, legalBallsInOver: 0, initialized: false };

const batsmen = ['V. Kohli', 'R. Sharma', 'S. Gill', 'S. Yadav', 'H. Pandya'];
const bowlers = ['J. Bumrah', 'M. Siraj', 'K. Yadav', 'A. Patel', 'S. Thakur'];

const ALLOWED_SIMULATE_MATCHES = ['demo', 'test-simulate'];

/**
 * Initialize match state for the simulator
 * @param {string} matchId - The match to initialize
 */
async function initMatchForSimulation(matchId) {
  let match = await Match.findById(matchId);

  // Check if match exists and has correct dataSource
  if (!match) {
    match = new Match({
      _id: matchId,
      name: `Simulated Match - ${matchId}`,
      status: 'LIVE',
      currentInnings: 1,
      currentOver: 1,
      lockedOvers: [],
      dataSource: 'simulator',
    });
    await match.save();
  } else if (match.dataSource !== 'simulator') {
    // Allow simulation only for demo/test matches
    if (!ALLOWED_SIMULATE_MATCHES.includes(matchId)) {
      return false;
    }
  }

  // Resume from the last persisted ball so restarts do not duplicate overs/balls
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

    match.currentInnings = demoState.innings;
    match.currentOver = demoState.over;
    await match.save();

    // Initialize the match counter to the last sequence number for existing balls
    await MatchCounter.findOneAndUpdate(
      { matchId },
      { seq: lastBall.seq },
      { upsert: true }
    );
  } else {
    demoState.innings = match.currentInnings || 1;
    demoState.over = match.currentOver || 1;
    demoState.legalBallsInOver = 0;

    // Initialize counter to 0 for empty matches
    await MatchCounter.findOneAndUpdate(
      { matchId },
      { seq: 0 },
      { upsert: true }
    );
  }

  demoState.matchId = matchId;
  demoState.initialized = true;
  return true;
}

async function simulateMatch(matchId) {
  if (!ALLOWED_SIMULATE_MATCHES.includes(matchId)) {
    const err = new Error(`Match ${matchId} cannot be simulated - only allowed matches: ${ALLOWED_SIMULATE_MATCHES.join(', ')}`);
    err.code = 'INVALID_MATCH';
    throw err;
  }

  // Initialize if needed
  if (!demoState.initialized || demoState.matchId !== matchId) {
    const initialized = await initMatchForSimulation(matchId);
    if (!initialized) {
      throw new Error(`Cannot initialize simulation for match ${matchId}`);
    }
  }

  let innings = demoState.innings;
  let over = demoState.over;
  let legalBallsInOver = demoState.legalBallsInOver;
  let isSimulating = false;

  isSimulating = true;
  try {
    // Check if innings is over (20 overs per innings)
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
    const wicket = random() < 5; // 5% chance
    const isLegal = random() >= 10; // 90% legal
    const finalRuns = isLegal ? runs : runs + 1; // extra run for wide/no-ball

    const ballNumber = isLegal ? legalBallsInOver + 1 : legalBallsInOver;
    const batsman = batsmen[Math.floor(Math.random() * batsmen.length)];
    const bowler = bowlers[Math.floor(Math.random() * bowlers.length)];
    const nonStriker = batsmen[Math.floor(Math.random() * batsmen.length)];

    await saveBall(
      matchId,
      innings,
      over,
      ballNumber,
      isLegal,
      finalRuns,
      wicket,
      batsman,
      bowler,
      nonStriker
    );

    if (isLegal) {
      legalBallsInOver += 1;
    }

    // Lock the current over as soon as its first ball is bowled
    const currentOverKey = `${innings}-${over}`;
    await Match.findByIdAndUpdate(matchId, {
      $addToSet: { lockedOvers: currentOverKey },
      $set: { currentInnings: innings, currentOver: over },
    });

    // Score predictions and advance when 6 legal balls complete the over
    if (legalBallsInOver >= 6) {
      const overBalls = await Ball.find({
        matchId,
        innings,
        over,
      }).lean();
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
          await Match.findByIdAndUpdate(matchId, {
            lockedOvers: [],
          });
        }
      }

      await Match.findByIdAndUpdate(matchId, {
        $set: { currentInnings: innings, currentOver: over },
      });
    }

    // Update state
    demoState.innings = innings;
    demoState.over = over;
    demoState.legalBallsInOver = legalBallsInOver;
  } finally {
    isSimulating = false;
  }

  return { matchId, innings, over };
}

async function initializeDemoForStartup() {
  const matchId = process.env.SIMULATOR_MATCH_ID || 'demo';
  const initialized = await initMatchForSimulation(matchId);
  if (initialized) {
    console.log(`Simulator initialized for match ${matchId}`);
  }
  return initialized;
}

function startSimulator() {
  const matchId = process.env.SIMULATOR_MATCH_ID || 'demo';
  const intervalMs = parseInt(process.env.SIMULATOR_INTERVAL_MS, 10) || 3000;

  // Initialize once at startup
  initMatchForSimulation(matchId).catch(console.error);

  if (demoInterval) {
    clearInterval(demoInterval);
  }
  demoInterval = setInterval(() => {
    simulateMatch(matchId).catch((err) => {
      if (err.code !== 'INVALID_MATCH') {
        console.error('Simulation error:', err);
      }
    });
  }, intervalMs);
  console.log(`Ball simulator started for match ${matchId}: 1 ball every ${intervalMs}ms`);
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
  initMatchForSimulation,
  initializeDemoForStartup,
  initDemoMatch: initMatchForSimulation,
  ALLOWED_SIMULATE_MATCHES,
};
