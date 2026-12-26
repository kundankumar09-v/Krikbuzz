const Ball = require('../models/Ball');
const MatchCounter = require('../models/MatchCounter');
const { generateBallCommentary } = require('./aiService');
const { broadcastBall, broadcastCommentary, broadcastWicket } = require('./wsService');

const pendingCommentary = new Set();

async function saveBall(matchId, innings, over, ballNumber, isLegal, runs, wicket, batsman, bowler, nonStriker) {
  // Atomically get next sequence number (safe across concurrent requests and multiple Node instances)
  const counter = await MatchCounter.getNextSequence(matchId);
  const seq = counter;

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
  let commentaryTask;
  commentaryTask = generateBallCommentary(ball)
    .then(async (commentary) => {
      if (!commentary) return;
      ball.commentary = commentary;
      await ball.save();
      broadcastCommentary(matchId, ball.seq, commentary);
    })
    .catch((err) => console.error('Commentary generation error:', err.message))
    .finally(() => pendingCommentary.delete(commentaryTask));
  pendingCommentary.add(commentaryTask);

  return ball;
}

async function waitForPendingCommentary() {
  await Promise.all(pendingCommentary);
}

async function getBallsAfter(matchId, since) {
  const parsed = since !== undefined ? parseInt(since, 10) : 0;
  const query = !Number.isNaN(parsed) && parsed > 0
    ? { matchId, seq: { $gt: parsed } }
    : { matchId };
  return Ball.find(query).sort({ seq: 1 }).lean();
}

module.exports = { saveBall, getBallsAfter, waitForPendingCommentary };
