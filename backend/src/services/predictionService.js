const Prediction = require('../models/Prediction');
const Match = require('../models/Match');
const User = require('../models/User');
const { bucketForRuns, scorePrediction } = require('../utils/scorecard');
const { broadcastPredictionScored } = require('./wsService');

async function submitPrediction(matchId, userId, { innings, over, bucket }) {
  const match = await Match.findById(matchId);
  if (!match) throw new Error('Match not found');

  const inningsNum = parseInt(innings, 10);
  const overNum = parseInt(over, 10);
  if (Number.isNaN(inningsNum) || inningsNum < 1 || Number.isNaN(overNum) || overNum < 1) {
    throw new Error('Valid innings and over numbers are required');
  }

  const overKey = `${inningsNum}-${overNum}`;
  if (match.lockedOvers && match.lockedOvers.includes(overKey)) {
    throw new Error('Predictions are locked for this over');
  }

  if (!['0-5', '6-10', '11+'].includes(bucket)) {
    throw new Error('Invalid bucket. Must be 0-5, 6-10, or 11+');
  }

  const existing = await Prediction.findOne({ matchId, userId, innings: inningsNum, over: overNum });
  if (existing) {
    throw new Error('You have already predicted for this over');
  }

  const user = await User.findById(userId);
  if (!user) throw new Error('User not found');

  const prediction = new Prediction({
    matchId,
    userId,
    innings: inningsNum,
    over: overNum,
    bucket,
    createdAt: new Date(),
  });

  try {
    await prediction.save();
  } catch (err) {
    if (err.code === 11000) {
      throw new Error('You have already predicted for this over');
    }
    throw err;
  }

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

  const userIds = Array.from(userPoints.keys());
  const users = userIds.length
    ? await User.find({ _id: { $in: userIds } }).select('name').lean()
    : [];
  const nameMap = new Map(users.map((u) => [u._id.toString(), u.name]));

  const entries = userIds.map((userId) => ({
    userId,
    name: nameMap.get(userId) || 'Unknown',
    totalPoints: userPoints.get(userId),
  }));

  entries.sort((a, b) => b.totalPoints - a.totalPoints);
  return entries;
}

async function getMyPredictions(matchId, userId, innings, over) {
  const query = { matchId, userId };
  if (!Number.isNaN(innings) && innings >= 1) query.innings = innings;
  if (!Number.isNaN(over) && over >= 1) query.over = over;

  const predictions = await Prediction.find(query).lean();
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
