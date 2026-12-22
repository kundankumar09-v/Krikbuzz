const Ball = require('../models/Ball');
const Match = require('../models/Match');
const { generateBallCommentary } = require('./aiService');
const { broadcastBall, replayBalls } = require('./wsService');

async function saveBall(matchId, innings, over, ballNumber, isLegal, runs, wicket, batsman, bowler, nonStriker) {
  // Get next sequence number
  const lastBall = await Ball.findOne({ matchId }).sort({ seq: -1 });
  const seq = lastBall ? lastBall.seq + 1 : 1;

  const ball = new Ball({
    matchId,
    seq,
    innings,
    over,
    ballNumber,
    isLegal,
    runs,
    wicket,
    batsman,
    bowler,
    nonStriker,
    createdAt: new Date(),
  });

  await ball.save();

  // Publish to WebSocket immediately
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
  broadcastBall(matchId, ballDto);

  // Generate AI commentary asynchronously (non-blocking)
  generateBallCommentary(ball).then((commentary) => {
    ball.commentary = commentary;
    ball.save().catch(console.error);
  }).catch(console.error);

  return ball;
}

async function getBallsAfter(matchId, since) {
  const query = since ? { matchId, seq: { $gt: parseInt(since) } } : { matchId };
  const balls = await Ball.find(query).sort({ seq: 1 }).lean();
  return balls;
}

module.exports = { saveBall, getBallsAfter };