function calculateOvers(balls) {
  const legalBalls = balls.filter(b => b.isLegal).length;
  const whole = Math.floor(legalBalls / 6);
  const remainder = legalBalls % 6;
  return parseFloat(`${whole}.${remainder}`);
}

function cricketOversToDecimal(overs) {
  if (!overs || overs <= 0) return 0;
  const whole = Math.floor(overs);
  const balls = Math.round((overs - whole) * 10);
  return whole + balls / 6;
}

function calculateRunRate(runs, overs, legalBallsCount) {
  let trueOvers;
  if (typeof legalBallsCount === 'number') {
    trueOvers = legalBallsCount / 6;
  } else {
    trueOvers = cricketOversToDecimal(overs);
  }
  if (!trueOvers || trueOvers <= 0) return 0;
  return Math.round((runs / trueOvers) * 100) / 100;
}

function getScorecard(balls, match) {
  const currentInnings = match?.currentInnings || (balls.length ? balls[balls.length - 1].innings : 1);
  const inningsBalls = balls.filter(b => b.innings === currentInnings);
  const scopedBalls = inningsBalls.length > 0 ? inningsBalls : balls;

  const totalRuns = scopedBalls.reduce((sum, b) => sum + (b.runs || 0), 0);
  const totalWickets = scopedBalls.filter(b => b.wicket).length;
  const legalBalls = scopedBalls.filter(b => b.isLegal).length;
  const overs = calculateOvers(scopedBalls);
  const runRate = calculateRunRate(totalRuns, overs, legalBalls);

  const currentOver = match?.currentOver || (scopedBalls.length ? scopedBalls[scopedBalls.length - 1].over : 1);

  // Count legal balls bowled in the current over
  let ballsInCurrentOver = 0;
  for (let i = scopedBalls.length - 1; i >= 0; i--) {
    if (scopedBalls[i].over === currentOver && scopedBalls[i].innings === currentInnings) {
      if (scopedBalls[i].isLegal) ballsInCurrentOver++;
    } else if (scopedBalls[i].over < currentOver) {
      break;
    }
  }

  return {
    runs: totalRuns,
    wickets: totalWickets,
    overs,
    runRate,
    currentInnings,
    currentOver,
    ballsInCurrentOver,
  };
}

function bucketForRuns(totalRuns) {
  if (totalRuns <= 5) return '0-5';
  if (totalRuns <= 10) return '6-10';
  return '11+';
}

const BUCKET_ORDER = { '0-5': 0, '6-10': 1, '11+': 2 };

function scorePrediction(predicted, actual) {
  if (predicted === actual) return 10;
  const pIdx = BUCKET_ORDER[predicted];
  const aIdx = BUCKET_ORDER[actual];
  if (pIdx === undefined || aIdx === undefined) return 0;
  if (Math.abs(pIdx - aIdx) === 1) return 3;
  return 0;
}

module.exports = {
  calculateOvers,
  calculateRunRate,
  getScorecard,
  bucketForRuns,
  scorePrediction,
};
