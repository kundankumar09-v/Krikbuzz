// Live two-instance Redis / WebSocket scaling test.
//
// Spins up TWO real backend processes (ports 8081 and 8082) sharing one Redis
// service, then connects WebSocket clients to each instance and asserts:
//   1. A ball broadcast on instance A reaches the client on instance B exactly
//      once (cross-instance fan-out via Redis).
//   2. The originating instance does not rebroadcast its own message back to
//      its own client (no rebroadcast loop via sourceInstance filtering).
//
// Requires: redis://localhost:6379 and mongodb://localhost:27017 to be running.

jest.setTimeout(90000);

const { spawn } = require('child_process');
const path = require('path');
const WebSocket = require('ws');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

const JWT_SECRET = 'scale-test-secret-min-32-chars-long';
const MONGODB_URI = 'mongodb://localhost:27017/krikbuzz-scale';
const REDIS_URL = 'redis://localhost:6379';

function startBackend(port) {
  const nodeCmd = process.execPath;
  const proc = spawn(nodeCmd, ['server.js'], {
    cwd: path.resolve(__dirname, '../..'),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      MONGODB_URI,
      REDIS_URL,
      JWT_SECRET,
      CLIENT_URL: 'http://localhost:5173',
      LIVE_DATA_PROVIDER: 'simulator',
      SPORTMONKS_API_TOKEN: '',
      NVIDIA_API_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  proc.stdout.on('data', (chunk) => { output += chunk.toString(); });
  proc.stderr.on('data', (chunk) => { output += chunk.toString(); });
  proc.startupOutput = () => output;
  return proc;
}

function waitFor(port, timeoutMs = 90000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const attempt = async () => {
      try {
        const res = await fetch(`http://localhost:${port}/api/health`);
        if (res.ok) return resolve();
      } catch {}
      if (Date.now() - start > timeoutMs) {
        return reject(new Error(`Timed out waiting for backend on port ${port}`));
      }
      setTimeout(attempt, 500);
    };
    attempt();
  });
}

function openClient(port, token, since = 0) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(
      `ws://localhost:${port}/ws?matchId=scale&since=${since}&token=${token}`
    );
    const messages = [];
    const timeout = setTimeout(() => reject(new Error(`WebSocket to ${port} did not connect`)), 15000);
    ws.on('open', () => { clearTimeout(timeout); resolve({ ws, messages }); });
    ws.on('message', (raw) => { messages.push(JSON.parse(raw)); });
    ws.on('error', reject);
  });
}

let procA, procB;

beforeAll(async () => {
  procA = startBackend(8081);
  procB = startBackend(8082);
  await waitFor(8081);
  await waitFor(8082);

  await mongoose.connect(MONGODB_URI);
  const Match = require('../models/Match');
  const Ball = require('../models/Ball');
  const MatchCounter = require('../models/MatchCounter');
  await Match.findOneAndUpdate(
    { _id: 'scale' },
    {
      $set: {
        name: 'Scale Test Match',
        status: 'LIVE',
        currentInnings: 1,
        currentOver: 1,
        lockedOvers: [],
      },
    },
    { upsert: true, new: true }
  );
  await Ball.deleteMany({ matchId: 'scale' });
  await MatchCounter.deleteMany({ matchId: 'scale' });

  const token = jwt.sign(
    { userId: 'scale-user', email: 'scale@test.com', role: 'FAN' },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
  globalThis.__SCALE_TOKEN__ = token;
});

afterAll(async () => {
  try { procA.kill(); } catch {}
  try { procB.kill(); } catch {}
  try {
    const pubsub = require('../services/pubsub');
    if (pubsub && typeof pubsub.close === 'function') pubsub.close();
  } catch {}
  try { await mongoose.disconnect(); } catch {}
});

test('a ball broadcast on instance A reaches instance B exactly once, no rebroadcast loop on A', async () => {
  const token = globalThis.__SCALE_TOKEN__;
  const clientA = await openClient(8081, token, 0);
  const clientB = await openClient(8082, token, 0);

  // Wait for connections to settle (replay buffers initialized).
  await new Promise((resolve) => setTimeout(resolve, 300));

  // Wait for the test process's pubsub to be connected to Redis so that
  // saveBall's broadcast actually publishes to the shared bus.
  const pubsub = require('../services/pubsub');
  for (let i = 0; i < 50; i += 1) {
    if (pubsub.isRedisConnected()) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  // Save a ball via the test process; it publishes to Redis, and both
  // backends relay it to their own WebSocket clients.
  const { saveBall } = require('../services/ballService');
  await saveBall('scale', 1, 1, 1, true, 4, false, 'A Batter', 'B Bowler', 'C Batter');

  // Allow Redis fan-out + local delivery.
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const ballsA = clientA.messages.filter((m) => m.type === 'ball');
  const ballsB = clientB.messages.filter((m) => m.type === 'ball');

  clientA.ws.close();
  clientB.ws.close();

  // Instance A delivered locally once (no Redis duplicate back to itself).
  expect(ballsA).toHaveLength(1);
  // Instance B received it via Redis exactly once.
  expect(ballsB).toHaveLength(1);
  expect(ballsB[0]).toEqual(expect.objectContaining({ seq: 1, runs: 4, isLegal: true }));
});
