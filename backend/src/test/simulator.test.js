const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongod;
let Match;
let Ball;
let startSimulator;
let stopSimulator;
let waitForPendingCommentary;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ instance: { port: 0, launchTimeout: 30000 } });
  await mongoose.connect(mongod.getUri());
  Match = require('../models/Match');
  Ball = require('../models/Ball');
  ({ startSimulator, stopSimulator } = require('../services/simulator'));
  ({ waitForPendingCommentary } = require('../services/ballService'));
});

afterAll(async () => {
  stopSimulator();
  await waitForPendingCommentary();
  require('../services/pubsub').close();
  await mongoose.disconnect();
  await mongod.stop();
});

afterEach(async () => {
  stopSimulator();
  await waitForPendingCommentary();
  for (const collection of Object.values(mongoose.connection.collections)) {
    await collection.deleteMany({});
  }
});

test('startup creates a persistent LIVE demo match and keeps its ball feed advancing', async () => {
  await startSimulator('demo', { intervalMs: 20 });
  await new Promise((resolve) => setTimeout(resolve, 100));
  stopSimulator();

  const match = await Match.findById('demo').lean();
  const balls = await Ball.find({ matchId: 'demo' }).sort({ seq: 1 }).lean();

  expect(match).toEqual(expect.objectContaining({
    _id: 'demo',
    status: 'LIVE',
    dataSource: 'simulator',
  }));
  expect(balls.length).toBeGreaterThanOrEqual(2);
  expect(balls[0].seq).toBe(1);
  expect(balls.every((ball, index) => index === 0 || ball.seq > balls[index - 1].seq)).toBe(true);
  await waitForPendingCommentary();
});

test('startup repairs an existing demo match to LIVE even when another provider was configured', async () => {
  await Match.create({
    _id: 'demo',
    name: 'Old Provider Match',
    status: 'COMPLETED',
    currentInnings: 1,
    currentOver: 1,
    dataSource: 'sportmonks',
  });

  await startSimulator('demo', { intervalMs: 3000 });
  stopSimulator();

  const match = await Match.findById('demo').lean();
  expect(match.status).toBe('LIVE');
  expect(match.dataSource).toBe('simulator');
  expect(match.name).toBe('Krikbuzz Demo Match');
});
