const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

jest.setTimeout(30000);

let app;
let mongod;
let token;
let userId;
let saveBall;
let waitForPendingCommentary;
let Match;
let Ball;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ instance: { port: 0, launchTimeout: 30000 } });
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET = 'test-secret-key-min-32-characters-long';
  await mongoose.connect(process.env.MONGODB_URI);

  const User = require('../models/User');
  Match = require('../models/Match');
  Ball = require('../models/Ball');
  const ballService = require('../services/ballService');
  saveBall = ballService.saveBall;
  waitForPendingCommentary = ballService.waitForPendingCommentary;
  const authRouter = require('../routes/auth');

  // Create user and token
  const hashedPassword = await bcrypt.hash('password123', 10);
  const user = new User({
    email: 'test@example.com',
    password: hashedPassword,
    name: 'Test User',
    role: 'ADMIN',
  });
  await user.save();
  userId = user._id.toString();
  token = jwt.sign(
    { userId: user._id, email: user.email, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '24h' }
  );

  // Create test match
  await Match.create({
    _id: 'sequence-test-match',
    name: 'Sequence Test Match',
    status: 'LIVE',
    currentInnings: 1,
    currentOver: 1,
    lockedOvers: [],
  });

  app = express();
  app.use(express.json());
  app.use('/api/auth', authRouter);
});

afterAll(async () => {
  if (waitForPendingCommentary) await waitForPendingCommentary();
  require('../services/pubsub').close();
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
  if (mongod) await mongod.stop();
});

describe('Ball sequence race conditions', () => {
  test('Concurrently saving 50 balls for same match produces unique, strictly increasing, gap-free sequences', async () => {
    const matchId = 'sequence-test-match';

    // Clear any existing balls for this test
    await Ball.deleteMany({ matchId });

    // Generate 50 balls concurrently
    const ballCount = 50;
    const savePromises = [];

    for (let i = 0; i < ballCount; i++) {
      savePromises.push(
        saveBall(
          matchId,
          1,
          1,
          (i % 6) + 1,
          true,
          Math.floor(Math.random() * 7),
          false,
          'A Batter',
          'A Bowler',
          'B Batter'
        )
      );
    }

    const balls = await Promise.all(savePromises);

    // Verify all balls were saved
    expect(balls).toHaveLength(ballCount);

    // Fetch all balls from DB and sort by seq
    const persistedBalls = await Ball.find({ matchId })
      .sort({ seq: 1 })
      .lean();

    expect(persistedBalls).toHaveLength(ballCount);

    // Verify all sequences are unique
    const sequences = persistedBalls.map((b) => b.seq);
    const uniqueSequences = new Set(sequences);
    expect(uniqueSequences.size).toBe(ballCount);

    // Verify sequences are strictly increasing with no gaps
    for (let i = 0; i < persistedBalls.length; i++) {
      expect(persistedBalls[i].seq).toBe(i + 1);
    }

    // Verify all balls have valid data
    for (const ball of persistedBalls) {
      expect(ball.matchId).toBe(matchId);
      expect(ball.seq).toBeGreaterThan(0);
      expect(ball.innings).toBe(1);
      expect(ball.over).toBe(1);
      expect(ball.ballNumber).toBeGreaterThan(0);
      expect(ball.ballNumber).toBeLessThanOrEqual(6);
      expect(ball.isLegal).toBe(true);
      expect(ball.batsman).toBe('A Batter');
      expect(ball.bowler).toBe('A Bowler');
    }
  });

  test('Subsequent saves continue sequence after persistence', async () => {
    const matchId = 'sequence-test-match';

    // Get the current max sequence
    const lastBall = await Ball.findOne({ matchId }).sort({ seq: -1 });
    const lastSeq = lastBall ? lastBall.seq : 0;

    // Save one more ball
    const newBall = await saveBall(
      matchId,
      1,
      1,
      1,
      true,
      4,
      false,
      'A Batter',
      'A Bowler',
      'B Batter'
    );

    expect(newBall.seq).toBe(lastSeq + 1);

    // Verify it was persisted
    const persisted = await Ball.findOne({ matchId, seq: lastSeq + 1 });
    expect(persisted).not.toBeNull();
  });

  test('Multiple matches have independent sequence counters', async () => {
    const firstMatchId = 'sequence-independent-match-1';

    // Create second match
    await Match.create({
      _id: 'sequence-test-match-2',
      name: 'Sequence Test Match 2',
      status: 'LIVE',
      currentInnings: 1,
      currentOver: 1,
      lockedOvers: [],
    });

    // Save balls to match 1
    const ball1 = await saveBall(
      firstMatchId,
      1,
      1,
      1,
      true,
      1,
      false,
      'A Batter',
      'A Bowler',
      'B Batter'
    );

    // Save balls to match 2
    const ball2 = await saveBall(
      'sequence-test-match-2',
      1,
      1,
      1,
      true,
      2,
      false,
      'C Batter',
      'C Bowler',
      'D Batter'
    );

    // Both should start at sequence 1 (independent)
    expect(ball1.seq).toBe(1);
    expect(ball2.seq).toBe(1);
  });
});