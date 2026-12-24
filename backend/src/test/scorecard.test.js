const {
  getScorecard,
  bucketForRuns,
  scorePrediction,
  calculateOvers,
  calculateRunRate,
} = require('../utils/scorecard');

test('calculateOvers converts legal balls to overs', () => {
  expect(calculateOvers([])).toBe(0);
  expect(
    calculateOvers([
      { isLegal: true },
      { isLegal: true },
      { isLegal: true },
      { isLegal: true },
      { isLegal: true },
      { isLegal: true },
    ])
  ).toBe(1);
  expect(calculateOvers([{ isLegal: true }, { isLegal: true }])).toBe(0.2);
  expect(calculateOvers([{ isLegal: false }, { isLegal: true }])).toBe(0.1);
});

test('calculateRunRate uses true overs rather than cricket notation', () => {
  expect(calculateRunRate(0, 0, 0)).toBe(0);
  // 9 legal balls = 1.3 overs = 1.5 true overs; 15 runs / 1.5 = 10.00
  expect(calculateRunRate(15, 1.3, 9)).toBe(10);
  expect(calculateRunRate(15, 1.3)).toBe(10);
});

test('bucketForRuns maps runs to bucket', () => {
  expect(bucketForRuns(3)).toBe('0-5');
  expect(bucketForRuns(5)).toBe('0-5');
  expect(bucketForRuns(6)).toBe('6-10');
  expect(bucketForRuns(8)).toBe('6-10');
  expect(bucketForRuns(11)).toBe('11+');
  expect(bucketForRuns(12)).toBe('11+');
});

test('scorePrediction scores correctly', () => {
  expect(scorePrediction('6-10', '6-10')).toBe(10);
  expect(scorePrediction('0-5', '6-10')).toBe(3);
  expect(scorePrediction('6-10', '0-5')).toBe(3);
  expect(scorePrediction('6-10', '11+')).toBe(3);
  expect(scorePrediction('11+', '6-10')).toBe(3);
  expect(scorePrediction('0-5', '11+')).toBe(0);
  expect(scorePrediction('11+', '0-5')).toBe(0);
});

test('getScorecard computes correct totals and ignores extras for overs', () => {
  const balls = [
    { runs: 4, wicket: false, isLegal: true, over: 1, innings: 1 },
    { runs: 1, wicket: false, isLegal: false, over: 1, innings: 1 },
    { runs: 6, wicket: true, isLegal: true, over: 1, innings: 1 },
    { runs: 1, wicket: false, isLegal: true, over: 1, innings: 1 },
    { runs: 0, wicket: false, isLegal: true, over: 1, innings: 1 },
    { runs: 2, wicket: false, isLegal: true, over: 1, innings: 1 },
    { runs: 4, wicket: false, isLegal: true, over: 1, innings: 1 },
  ];
  const match = { currentInnings: 1, currentOver: 1 };
  const scorecard = getScorecard(balls, match);
  expect(scorecard.runs).toBe(18);
  expect(scorecard.wickets).toBe(1);
  expect(scorecard.overs).toBe(1);
  expect(scorecard.runRate).toBe(18);
  expect(scorecard.ballsInCurrentOver).toBe(6);
});
