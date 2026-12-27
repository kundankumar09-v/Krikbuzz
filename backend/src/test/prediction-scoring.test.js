// End-to-end prediction scoring: submit -> scoreOver -> points -> leaderboard.

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

jest.setTimeout(30000);

let app;
let mongod;
let Match;
let Prediction;
let User;
let scoreOver;
let getLeaderboard;
let getMyPredictions;

const JWT_SECRET = 'test-secret-key-min-32-chars-long';

function makeToken(role, id) {
  return jwt.sign({ userId: id, email: `${role}@test.com`, role }, JWT_SECRET, { expiresIn: '24h' });
}

const hash = (p) => bcrypt.hash(p, 10);

async function seedUsers() {
  const fan = await User.create({ email: 'fan1@test.com', password: await hash('pw123'), name: 'Fan One', role: 'FAN' });
  const fan2 = await User.create({ email: 'fan2@test.com', password: await hash('pw123'), name: 'Fan Two', role: 'FAN' });
  const admin = await User.create({ email: 'admin@test.com', password: await hash('pw123'), name: 'Admin', role: 'ADMIN' });
  return {
    fanId: fan._id.toString(),
    fanToken: makeToken('fan', fan._id.toString()),
    fan2Id: fan2._id.toString(),
    fan2Token: makeToken('fan', fan2._id.toString()),
    adminToken: makeToken('admin', admin._id.toString()),
  };
}

beforeAll(async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  mongod = await MongoMemoryServer.create({ instance: { port: 0, launchTimeout: 30000 } });
  process.env.MONGODB_URI = mongod.getUri();
  await mongoose.connect(process.env.MONGODB_URI);

  User = require('../models/User');
  Match = require('../models/Match');
  Prediction = require('../models/Prediction');
  ({ scoreOver, getLeaderboard, getMyPredictions } = require('../services/predictionService'));

  const predictionRouter = require('../routes/predictions');
  const { authenticate } = require('../middleware/auth');
  const leaderboardRouter = require('../routes/leaderboard');

  app = express();
  app.use(express.json());
  app.use('/api/matches', authenticate, predictionRouter);
  app.use('/api/matches', authenticate, leaderboardRouter);

  await Match.create({ _id: 'scoring-match', name: 'Scoring Match', status: 'LIVE', currentInnings: 1, currentOver: 1, lockedOvers: [] });
});

afterAll(async () => {
  require('../services/pubsub').close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) await collections[key].deleteMany({});
  // Re-seed the match (users are recreated per test).
  await Match.create({ _id: 'scoring-match', name: 'Scoring Match', status: 'LIVE', currentInnings: 1, currentOver: 1, lockedOvers: [] });
});

test('fan can submit predictions for an over', async () => {
  const { fanId, fanToken } = await seedUsers();
  const res = await request(app)
    .post('/api/matches/scoring-match/predictions')
    .set('Authorization', `Bearer ${fanToken}`)
    .send({ innings: 1, over: 1, bucket: '6-10' });
  expect(res.status).toBe(200);
  expect(res.body.bucket).toBe('6-10');
});

test('duplicate prediction for same over is rejected', async () => {
  const { fanId, fanToken } = await seedUsers();
  await request(app)
    .post('/api/matches/scoring-match/predictions')
    .set('Authorization', `Bearer ${fanToken}`)
    .send({ innings: 1, over: 1, bucket: '6-10' });

  const res = await request(app)
    .post('/api/matches/scoring-match/predictions')
    .set('Authorization', `Bearer ${fanToken}`)
    .send({ innings: 1, over: 1, bucket: '0-5' });
  expect(res.status).toBe(422);
});

test('admin cannot submit predictions (fan only)', async () => {
  const { adminToken } = await seedUsers();
  const res = await request(app)
    .post('/api/matches/scoring-match/predictions')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ innings: 1, over: 1, bucket: '6-10' });
  expect(res.status).toBe(403);
});

test('scoreOver awards points and updates leaderboard and my predictions', async () => {
  const { fanId, fanToken, fan2Id, fan2Token } = await seedUsers();

  await request(app)
    .post('/api/matches/scoring-match/predictions')
    .set('Authorization', `Bearer ${fanToken}`)
    .send({ innings: 1, over: 4, bucket: '6-10' });

  await request(app)
    .post('/api/matches/scoring-match/predictions')
    .set('Authorization', `Bearer ${fan2Token}`)
    .send({ innings: 1, over: 4, bucket: '0-5' });

  // Over 4 produces 8 runs → bucket 6-10. Fan One gets 10 (exact), Fan Two gets 3 (adjacent).
  await scoreOver('scoring-match', 1, 4, 8);

  const leaderboard = await getLeaderboard('scoring-match');
  expect(leaderboard.length).toBe(2);
  expect(leaderboard[0].totalPoints).toBe(10);
  expect(leaderboard[0].userId).toBe(fanId);
  expect(leaderboard[1].totalPoints).toBe(3);

  const mine = await getMyPredictions('scoring-match', fanId, 1, 4);
  expect(mine.length).toBe(1);
  expect(mine[0].bucket).toBe('6-10');
  expect(mine[0].points).toBe(10);

  const fan2Mine = await getMyPredictions('scoring-match', fan2Id, 1, 4);
  expect(fan2Mine[0].points).toBe(3);
});
