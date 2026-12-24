const Ball = require('../models/Ball');
const Match = require('../models/Match');
const { saveBall } = require('./ballService');
const { scoreOver } = require('./predictionService');

let demoInterval = null;
let demoInnings = 1;
let demoOver = 1;
let demoLegalBallsInOver = 0;
let demoInitialized = false;
let isSimulating = false;

const batsmen = ['V. Kohli', 'R. Sharma', 'S. Gill', 'S. Yadav', 'H. Pandya'];
const bowlers = ['J. Bumrah', 'M. Siraj', 'K. Yadav', 'A. Patel', 'S. Thakur'];

async function initDemoMatch() {
  const matchId = process.env.SIMULATOR_MATCH_ID || 'demo';
  let match = await Match.findById(matchId);
  if (!match) {
    match = new Match({
      _id: matchId,
      name: 'Demo Match - Krikbuzz Live',
      status: 'LIVE',
      currentInnings: 1,
      currentOver: 1,
      lockedOvers: [],
    });
    await match.save();
  }

  // Resume from the last persisted ball so restarts do not duplicate overs/balls
  const lastBall = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
  if (lastBall) {
    demoInnings = lastBall.innings;
    demoOver = lastBall.over;
    const legalBalls = await Ball.countDocuments({
      matchId,
      innings: demoInnings,
      over: demoOver,
      isLegal: true,
    });
    if (legalBalls >= 6) {
      demoLegalBallsInOver = 0;
      demoOver += 1;
      if (demoOver > 20) {
        if (demoInnings === 1) {
          demoInnings = 2;
          demoOver = 1;
        } else {
          demoInnings = 1;
          demoOver = 1;
        }
      }
    } else {
      demoLegalBallsInOver = legalBalls;
    }

    match.currentInnings = demoInnings;
    match.currentOver = demoOver;
    await match.save();
  } else {
    demoInnings = match.currentInnings || 1;
    demoOver = match.currentOver || 1;
    demoLegalBallsInOver = 0;
  }

  demoInitialized = true;
}

async function simulateDemoMatch() {
  if (isSimulating) return;
  isSimulating = true;

  try {
    const matchId = process.env.SIMULATOR_MATCH_ID || 'demo';

    if (!demoInitialized) {
      await initDemoMatch();
    }

    // Check if innings is over (20 overs per innings)
    if (demoOver > 20) {
      if (demoInnings === 1) {
        demoInnings = 2;
        demoOver = 1;
        demoLegalBallsInOver = 0;
      } else {
        // Match complete - loop cleanly into a new cycle
        demoInnings = 1;
        demoOver = 1;
        demoLegalBallsInOver = 0;
        await Match.findByIdAndUpdate(matchId, {
          currentInnings: 1,
          currentOver: 1,
          lockedOvers: [],
          status: 'LIVE',
        });
      }
    }

    const random = () => Math.floor(Math.random() * 100);
    const runs = Math.floor(Math.random() * 7); // 0-6
    const wicket = random() < 5; // 5% chance
    const isLegal = random() >= 10; // 90% legal
    const finalRuns = isLegal ? runs : runs + 1; // extra run for wide/no-ball

    const ballNumber = isLegal ? demoLegalBallsInOver + 1 : demoLegalBallsInOver;
    const batsman = batsmen[Math.floor(Math.random() * batsmen.length)];
    const bowler = bowlers[Math.floor(Math.random() * bowlers.length)];
    const nonStriker = batsmen[Math.floor(Math.random() * batsmen.length)];

    await saveBall(
      matchId,
      demoInnings,
      demoOver,
      ballNumber,
      isLegal,
      finalRuns,
      wicket,
      batsman,
      bowler,
      nonStriker
    );

    if (isLegal) {
      demoLegalBallsInOver += 1;
    }

    // Lock the current over as soon as its first ball is bowled
    const currentOverKey = `${demoInnings}-${demoOver}`;
    await Match.findByIdAndUpdate(matchId, {
      $addToSet: { lockedOvers: currentOverKey },
      $set: { currentInnings: demoInnings, currentOver: demoOver },
    });

    // Score predictions and advance when 6 legal balls complete the over
    if (demoLegalBallsInOver >= 6) {
      const overBalls = await Ball.find({
        matchId,
        innings: demoInnings,
        over: demoOver,
      }).lean();
      const totalRuns = overBalls.reduce((sum, b) => sum + (b.runs || 0), 0);

      await scoreOver(matchId, demoInnings, demoOver, totalRuns);

      demoLegalBallsInOver = 0;
      demoOver += 1;

      if (demoOver > 20) {
        if (demoInnings === 1) {
          demoInnings = 2;
          demoOver = 1;
        } else {
          demoInnings = 1;
          demoOver = 1;
          await Match.findByIdAndUpdate(matchId, {
            lockedOvers: [],
          });
        }
      }

      await Match.findByIdAndUpdate(matchId, {
        $set: { currentInnings: demoInnings, currentOver: demoOver },
      });
    }
  } finally {
    isSimulating = false;
  }
}

function startSimulator() {
  const intervalMs = parseInt(process.env.SIMULATOR_INTERVAL_MS, 10) || 3000;
  if (demoInterval) {
    clearInterval(demoInterval);
  }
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

module.exports = { startSimulator, stopSimulator, triggerSimulation, initDemoMatch };
