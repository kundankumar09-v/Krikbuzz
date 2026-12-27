const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

let app;
let mongod;
let userId;
let token;
let Match;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ instance: { port: 0, launchTimeout: 30000 } });
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET = 'test-secret-key-min-32-chars-long';
  await mongoose.connect(process.env.MONGODB_URI);

  const User = require('../models/User');
  Match = require('../models/Match');
  const authRouter = require('../routes/auth');
  const predictionRouter = require('../routes/predictions');
  const { authenticate } = require('../middleware/auth');

  // Create admin user
  const admin = new User({
    email: 'admin@test.com',
    password: await bcrypt.hash('password123', 10),
    name: 'Admin',
    role: 'ADMIN',
  });
  await admin.save();

  // Create fan user
  const fan = new User({
    email: 'fan@test.com',
    password: await bcrypt.hash('password123', 10),
    name: 'Fan',
    role: 'FAN',
  });
  await fan.save();
  userId = fan._id.toString();

  token = jwt.sign(
    { userId: fan._id, email: fan.email, role: fan.role },
    process.env.JWT_SECRET,
    { expiresIn: '24h' }
  );

  // Create match
  await Match.create({
    _id: 'demo',
    name: 'Demo Match',
    status: 'LIVE',
    currentInnings: 1,
    currentOver: 1,
    lockedOvers: [],
  });

  app = express();
  app.use(express.json());
  app.use('/api/auth', authRouter);
  app.use('/api/matches', authenticate, predictionRouter);
});

afterAll(async () => {
  require('../services/pubsub').close();
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
  if (mongod) {
    await mongod.stop();
  }
});

test('POST /api/matches/demo/predictions creates prediction', async () => {
  const res = await request(app)
    .post('/api/matches/demo/predictions')
    .set('Authorization', `Bearer ${token}`)
    .send({ innings: 1, over: 1, bucket: '6-10' });
  expect(res.status).toBe(200);
  expect(res.body.bucket).toBe('6-10');
});

test('POST /api/matches/demo/predictions rejects duplicate', async () => {
  const res = await request(app)
    .post('/api/matches/demo/predictions')
    .set('Authorization', `Bearer ${token}`)
    .send({ innings: 1, over: 1, bucket: '0-5' });
  expect(res.status).toBe(422);
});

test('GET /api/matches/demo/predictions returns my predictions', async () => {
  const res = await request(app)
    .get('/api/matches/demo/predictions?innings=1&over=1')
    .set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  expect(Array.isArray(res.body)).toBe(true);
  expect(res.body.length).toBe(1);
});

test('server rejects predictions for an over that has already started', async () => {
  await Match.updateOne({ _id: 'demo' }, { $addToSet: { lockedOvers: '1-4' } });
  const res = await request(app)
    .post('/api/matches/demo/predictions')
    .set('Authorization', `Bearer ${token}`)
    .send({ innings: 1, over: 4, bucket: '11+' });

  expect(res.status).toBe(422);
  expect(res.body.error).toMatch(/locked/i);
});

test.each([
  { innings: 0, over: 2, bucket: '0-5' },
  { innings: 1, over: 21, bucket: '0-5' },
  { innings: 1, over: 2, bucket: '5-10' },
])('rejects invalid prediction payload %#', async (prediction) => {
  const res = await request(app)
    .post('/api/matches/demo/predictions')
    .set('Authorization', `Bearer ${token}`)
    .send(prediction);

  expect(res.status).toBe(422);
});