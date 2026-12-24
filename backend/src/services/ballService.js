const Ball = require('../models/Ball');
const { generateBallCommentary } = require('./aiService');
const { broadcastBall, broadcastCommentary, broadcastWicket } = require('./wsService');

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

  // Push notification event for wickets
  if (ballDto.wicket) {
    broadcastWicket(matchId, ballDto);
  }

  // Generate AI commentary asynchronously (non-blocking)
  generateBallCommentary(ball)
    .then(async (commentary) => {
      if (!commentary) return;
      ball.commentary = commentary;
      await ball.save();
      broadcastCommentary(matchId, ball.seq, commentary);
    })
    .catch((err) => console.error('Commentary generation error:', err.message));

  return ball;
}

async function getBallsAfter(matchId, since) {
  const parsed = since !== undefined ? parseInt(since, 10) : 0;
  const query = !Number.isNaN(parsed) && parsed > 0
    ? { matchId, seq: { $gt: parsed } }
    : { matchId };
  return Ball.find(query).sort({ seq: 1 }).lean();
}

module.exports = { saveBall, getBallsAfter };
