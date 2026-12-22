const Ball = require('../models/Ball');
const Match = require('../models/Match');
const { saveBall } = require('./ballService');
const { scoreOver, getLeaderboard } = require('./predictionService');
const { bucketForRuns } = require('./utils/scorecard');
const { broadcastPredictionScored } = require('./wsService');

let demoInterval = null;
let demoInnings = 1;
let demoOver = 1;
let demoBall = 1;
let demoInitialized = false;

const batsmen = ['V. Kohli', 'R. Sharma', 'S. Gill', 'S. Yadav', 'H. Pandya'];
const bowlers = ['J. Bumrah', 'M. Siraj', 'K. Yadav', 'A. Patel', 'S. Thakur'];

async function initDemoMatch() {
  let match = await Match.findById('demo');
  if (!match) {
    match = new Match({
      _id: 'demo',
      name: 'Demo Match - Krikbuzz Live',
      status: 'LIVE',
      currentInnings: 1,
      currentOver: 1,
      lockedOvers: [],
    });
    await match.save();
  }
  demoInitialized = true;
}

async function simulateDemoMatch() {
  const matchId = process.env.SIMULATOR_MATCH_ID || 'demo';

  if (!demoInitialized) {
    await initDemoMatch();
  }

  // Check if innings is over (20 overs per innings)
  if (demoOver > 20) {
    if (demoInnings === 1) {
      demoInnings = 2;
      demoOver = 1;
      demoBall = 1;
    } else {
      // Match complete - reset
      demoInnings = 1;
      demoOver = 1;
      demoBall = 1;
      await initDemoMatch();
    }
  }

  const random = () => Math.floor(Math.random() * 100);
  const runs = Math.floor(Math.random() * 7); // 0-6
  const wicket = random() < 5; // 5% chance
  const isLegal = random() >= 10; // 90% legal

  let finalRuns = runs;
  if (!isLegal) {
    finalRuns = runs + 1; // extra run for wide/no-ball
  }

  const batsman = batsmen[Math.floor(Math.random() * batsmen.length)];
  const bowler = bowlers[Math.floor(Math.random() * bowlers.length)];
  const nonStriker = batsmen[Math.floor(Math.random() * batsmen.length)];

  await saveBall(
    matchId,
    demoInnings,
    demoOver,
    demoBall,
    isLegal,
    finalRuns,
    wicket,
    batsman,
    bowler,
    nonStriker
  );

  // Score predictions when an over completes (6 legal balls)
  if (isLegal && demoBall % 6 === 0) {
    const overBalls = await Ball.find({ matchId, innings: demoInnings, over: demoOver });
    const totalRuns = overBalls.reduce((sum, b) => sum + (b.runs || 0), 0);

    await scoreOver(matchId, demoInnings, demoOver, totalRuns);

    // Lock the next over
    const match = await Match.findById(matchId);
    if (match) {
      if (!match.lockedOvers) match.lockedOvers = [];
      match.lockedOvers.push(`${demoInnings}-${demoOver + 1}`);
      match.currentOver = demoOver + 1;
      await match.save();
    }
  }

  demoBall++;
  if (demoBall > 6) {
    demoBall = 1;
    demoOver++;
  }
}

function startSimulator() {
  const intervalMs = parseInt(process.env.SIMULATOR_INTERVAL_MS) || 3000;
  demoInterval = setInterval(() => {
    simulateDemoMatch().catch(console.error);
  }, intervalMs);
  console.log(`Ball simulator started: 1 ball every ${intervalMs}ms`);
}

function stopSimulator() {
  if (demoInterval) {
    clearInterval(demoInterval);
    demoInterval = null;
  }
}

function triggerSimulation() {
  return simulateDemoMatch();
}

module.exports = { startSimulator, stopSimulator, triggerSimulation };