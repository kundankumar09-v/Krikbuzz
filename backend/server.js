require('dotenv').config();

const express = require('express');
const cors = require('cors');
const http = require('http');
const path = require('path');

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

// Validate required configuration on startup
const NODE_ENV = process.env.NODE_ENV || 'development';
const isTestEnv = NODE_ENV === 'test';

// JWT secret validation (fail-fast in non-test environments)
if (!isTestEnv) {
  const JWTRun = require('./src/config/jwt'); // Trigger validation
}

const app = express();
const server = http.createServer(app);

// Middleware
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5173',
  credentials: true,
}));
app.use(express.json());

// Routes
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

// Initialize WebSocket
initWebSocket(server);

// Connect DB and start server
const PORT = process.env.PORT || 8080;

connectDB().then(() => {
  server.listen(PORT, () => {
    console.log(`Krikbuzz Live server running on port ${PORT}`);
  });

  if (process.env.LIVE_DATA_PROVIDER === 'simulator') {
    startSimulator();
  }
}).catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

module.exports = { app, server };