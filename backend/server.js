require('dotenv').config();

const express = require('express');
const cors = require('cors');
const http = require('http');

const { connectDB } = require('./src/config/db');
const { initWebSocket } = require('./src/services/wsService');
const { startSimulator } = require('./src/services/simulator');

const authRoutes = require('./src/routes/auth');
const matchRoutes = require('./src/routes/matches');
const ballRoutes = require('./src/routes/balls');
const predictionRoutes = require('./src/routes/predictions');
const leaderboardRoutes = require('./src/routes/leaderboard');
const chatRoutes = require('./src/routes/chat');
const askRoutes = require('./src/routes/ask');
const simulateRoutes = require('./src/routes/simulate');
const healthRoutes = require('./src/routes/health');
const inningsRoutes = require('./src/routes/innings');
const liveRoutes = require('./src/routes/live');

const NODE_ENV = process.env.NODE_ENV || 'development';
const isTestEnv = NODE_ENV === 'test';
const isVercel = Boolean(process.env.VERCEL);

if (!isTestEnv) {
  require('./src/config/jwt');
}

const app = express();
const server = http.createServer(app);

app.use(cors({
  origin: (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, ''),
  credentials: true,
}));
app.use(express.json());

let dbPromise = null;
const ensureDB = () => {
  if (!dbPromise) {
    dbPromise = connectDB().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
};

app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'Krikbuzz Live API' });
});

app.use('/api', async (req, res, next) => {
  if (req.path === '/health' || req.path.startsWith('/health/')) {
    return next();
  }
  try {
    await ensureDB();
    next();
  } catch (err) {
    console.error('Database connection failed:', err);
    const servers = err.reason?.servers ? [...err.reason.servers.values()] : [];
    const raw = process.env.MONGODB_URI || '';
    let dbHost = 'UNKNOWN';
    if (!raw) {
      dbHost = 'MISSING';
    } else if (raw !== raw.trim()) {
      dbHost = 'HAS_SPACES';
    } else if (/^['"]|['"]$/.test(raw)) {
      dbHost = 'HAS_QUOTES';
    } else if (raw.split('@').length > 2) {
      dbHost = 'UNENCODED_AT_IN_PASSWORD';
    } else {
      try {
        dbHost = new URL(raw).host;
      } catch {
        dbHost = 'INVALID_URI_FORMAT';
      }
    }
    res.status(500).json({
      error: 'Database connection failed',
      message: err.message,
      dbHost,
      code: err.code || null,
      cause: err.cause?.message || null,
      serverErrors: servers
        .map((s) => s.error && { address: s.address, message: s.error.message, code: s.error.code })
        .filter(Boolean),
    });
  }
});

app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/matches', matchRoutes);
app.use('/api/matches', ballRoutes);
app.use('/api/matches', predictionRoutes);
app.use('/api/matches', leaderboardRoutes);
app.use('/api/matches', chatRoutes);
app.use('/api/matches', askRoutes);
app.use('/api/matches', simulateRoutes);
app.use('/api/matches', inningsRoutes);
app.use('/api/live', liveRoutes);

if (!isVercel) {
  initWebSocket(server);
  const PORT = process.env.PORT || 8080;

  ensureDB().then(() => {
    return startSimulator('demo').then(({ intervalMs, redisAvailable }) => {
      if (redisAvailable) {
        console.log(`Demo simulator running with Redis distributed leadership (1 ball every ${intervalMs}ms)`);
      } else {
        console.log(`Demo simulator running in single-instance mode (1 ball every ${intervalMs}ms)`);
        console.log('For multi-instance deployment, configure Redis at REDIS_URL environment variable');
      }
      server.listen(PORT, () => {
        console.log(`Krikbuzz Live server running on port ${PORT}`);
      });
    });
  }).catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

app.app = app;
app.server = server;
module.exports = app;
