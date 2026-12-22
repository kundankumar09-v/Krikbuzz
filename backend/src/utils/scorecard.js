function calculateOvers(balls) {
  const legalBalls = balls.filter(b => b.isLegal).length;
  const whole = Math.floor(legalBalls / 6);
  const remainder = legalBalls % 6;
  return parseFloat(`${whole}.${remainder}`);
}

function calculateRunRate(runs, overs) {
  if (!overs || overs <= 0) return 0;
  return Math.round((runs / overs) * 100) / 100;
}

function getScorecard(balls, match) {
  const totalRuns = balls.reduce((sum, b) => sum + (b.runs || 0), 0);
  const totalWickets = balls.filter(b => b.wicket).length;
  const overs = calculateOvers(balls);
  const runRate = calculateRunRate(totalRuns, overs);

  const currentInnings = match?.currentInnings || 1;
  const currentOver = match?.currentOver || 1;

  // Count balls in current over
  let ballsInCurrentOver = 0;
  for (let i = balls.length - 1; i >= 0; i--) {
    if (balls[i].over === currentOver && balls[i].innings === currentInnings) {
      ballsInCurrentOver++;
    } else {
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

function scorePrediction(predicted, actual) {
  if (predicted === actual) return 10;
  const pair = new Set([predicted, actual]);
  if (pair.equals(new Set(['0-5', '6-10'])) || pair.equals(new Set(['6-10', '11+']))) return 3;
  return 0;
}

module.exports = { calculateOvers, calculateRunRate, getScorecard, bucketForRuns, scorePrediction };