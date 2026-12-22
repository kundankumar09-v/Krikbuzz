const Prediction = require('../models/Prediction');
const Match = require('../models/Match');
const User = require('../models/User');
const { bucketForRuns, scorePrediction } = require('../utils/scorecard');
const { broadcastPredictionScored } = require('./wsService');

async function submitPrediction(matchId, userId, { innings, over, bucket }) {
  const match = await Match.findById(matchId);
  if (!match) throw new Error('Match not found');

  const overKey = `${innings}-${over}`;
  if (match.lockedOvers && match.lockedOvers.includes(overKey)) {
    throw new Error('Predictions are locked for this over');
  }

  if (!['0-5', '6-10', '11+'].includes(bucket)) {
    throw new Error('Invalid bucket. Must be 0-5, 6-10, or 11+');
  }

  const existing = await Prediction.findOne({ matchId, userId, innings, over });
  if (existing) {
    throw new Error('You have already predicted for this over');
  }

  const user = await User.findById(userId);
  if (!user) throw new Error('User not found');

  const prediction = new Prediction({
    matchId,
    userId,
    innings,
    over,
    bucket,
    createdAt: new Date(),
  });

  await prediction.save();

  return {
    id: prediction._id,
    matchId: prediction.matchId,
    userId: prediction.userId,
    innings: prediction.innings,
    over: prediction.over,
    bucket: prediction.bucket,
    points: prediction.points,
  };
}

async function scoreOver(matchId, innings, over, totalRuns) {
  const actualBucket = bucketForRuns(totalRuns);

  const predictions = await Prediction.find({ matchId, innings, over });

  for (const p of predictions) {
    p.points = scorePrediction(p.bucket, actualBucket);
    await p.save();
  }

  broadcastPredictionScored(matchId, innings, over, actualBucket);
}

async function getLeaderboard(matchId) {
  const predictions = await Prediction.find({ matchId, points: { $ne: null } }).lean();

  const userPoints = new Map();
  for (const p of predictions) {
    const current = userPoints.get(p.userId) || 0;
    userPoints.set(p.userId, current + p.points);
  }

  const entries = [];
  for (const [userId, totalPoints] of userPoints.entries()) {
    const user = await User.findById(userId).select('name').lean();
    entries.push({
      userId,
      name: user ? user.name : 'Unknown',
      totalPoints,
    });
  }

  entries.sort((a, b) => b.totalPoints - a.totalPoints);
  return entries;
}

async function getMyPredictions(matchId, userId, innings, over) {
  const predictions = await Prediction.find({ matchId, userId, innings, over }).lean();
  return predictions.map(p => ({
    id: p._id,
    matchId: p.matchId,
    userId: p.userId,
    innings: p.innings,
    over: p.over,
    bucket: p.bucket,
    points: p.points,
  }));
}

module.exports = { submitPrediction, scoreOver, getLeaderboard, getMyPredictions };