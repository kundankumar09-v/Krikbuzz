const { WebSocketServer } = require('ws');
const Ball = require('../models/Ball');
const { verifyToken } = require('../config/jwt');
const { publish, subscribe, redisReady } = require('./pubsub');

const matchSessions = new Map(); // matchId -> Set of WebSocket connections
const sessionMatch = new Map();  // WebSocket -> matchId
const sessionLastSeq = new Map(); // WebSocket -> last seq

// Redis channels for cross-instance WebSocket scaling
const CHANNELS = {
  ball: 'krikbuzz:ball',
  chat: 'krikbuzz:chat',
  prediction: 'krikbuzz:prediction',
  wicket: 'krikbuzz:wicket',
};

function initWebSocket(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    let url;
    try {
      url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    } catch {
      ws.close(4000, 'Invalid URL');
      return;
    }

    const matchId = url.searchParams.get('matchId');
    const sinceParam = url.searchParams.get('since');
    const token = url.searchParams.get('token');

    if (!matchId) {
      ws.close(4000, 'matchId required');
      return;
    }

    if (!token) {
      ws.close(4001, 'Authentication token required');
      return;
    }

    try {
      verifyToken(token);
    } catch {
      ws.close(4001, 'Invalid or expired token');
      return;
    }

    // Register session
    if (!matchSessions.has(matchId)) {
      matchSessions.set(matchId, new Set());
    }
    matchSessions.get(matchId).add(ws);
    sessionMatch.set(ws, matchId);

    const parsedSince = parseInt(sinceParam, 10);
    const since = Number.isNaN(parsedSince) || parsedSince < 0 ? 0 : parsedSince;
    sessionLastSeq.set(ws, since);

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' }));
        }
      } catch {
        // Ignore malformed messages
      }
    });

    ws.on('close', () => {
      removeSession(ws);
    });

    ws.on('error', () => {
      removeSession(ws);
    });

    ws.send(JSON.stringify({ type: 'connected', matchId, since }));

    // Replay missed balls in order before subsequent live updates
    if (sinceParam !== null && sinceParam !== undefined) {
      try {
        const missedBalls = await Ball.find({ matchId, seq: { $gt: since } })
          .sort({ seq: 1 })
          .limit(200)
          .lean();
        if (missedBalls.length > 0 && ws.readyState === 1) {
          replayBalls(ws, missedBalls);
          sessionLastSeq.set(ws, missedBalls[missedBalls.length - 1].seq);
        }
      } catch (err) {
        console.error('WS replay error:', err);
      }
    }
  });

  // Subscribe to Redis channels so balls/chat/predictions published by
  // OTHER backend instances are fanned out to local WS clients (G1 scaling).
  if (redisReady) {
    subscribe(CHANNELS.ball, (msg) => {
      try {
        const { matchId, ballDto } = JSON.parse(msg);
        broadcastBall(matchId, ballDto);
      } catch {}
    });
    subscribe(CHANNELS.chat, (msg) => {
      try {
        const { matchId, message } = JSON.parse(msg);
        broadcastChat(matchId, message);
      } catch {}
    });
    subscribe(CHANNELS.prediction, (msg) => {
      try {
        const { matchId, innings, over, actualBucket } = JSON.parse(msg);
        broadcastPredictionScored(matchId, innings, over, actualBucket);
      } catch {}
    });
    subscribe(CHANNELS.wicket, (msg) => {
      try {
        const { matchId, ballDto } = JSON.parse(msg);
        broadcastBall(matchId, ballDto);
      } catch {}
    });
  }

  return wss;
}

function removeSession(ws) {
  const matchId = sessionMatch.get(ws);
  if (matchId) {
    const sessions = matchSessions.get(matchId);
    if (sessions) {
      sessions.delete(ws);
    }
    sessionMatch.delete(ws);
  }
  sessionLastSeq.delete(ws);
}

function broadcastBall(matchId, ballDto) {
  const message = JSON.stringify({
    type: 'ball',
    seq: ballDto.seq,
    innings: ballDto.innings,
    over: ballDto.over,
    ballNumber: ballDto.ballNumber,
    isLegal: ballDto.isLegal,
    runs: ballDto.runs,
    wicket: ballDto.wicket,
    batsman: ballDto.batsman,
    bowler: ballDto.bowler,
    commentary: ballDto.commentary,
    createdAt: ballDto.createdAt,
  });

  const sessions = matchSessions.get(matchId);
  if (sessions) {
    for (const ws of sessions) {
      if (ws.readyState === 1) {
        ws.send(message);
        sessionLastSeq.set(ws, ballDto.seq);
      }
    }
  }

  publish(CHANNELS.ball, JSON.stringify({ matchId, ballDto }));
}

function broadcastWicket(matchId, ballDto) {
  const message = JSON.stringify({
    type: 'wicket',
    seq: ballDto.seq,
    innings: ballDto.innings,
    over: ballDto.over,
    ballNumber: ballDto.ballNumber,
    runs: ballDto.runs,
    batsman: ballDto.batsman,
    bowler: ballDto.bowler,
    createdAt: ballDto.createdAt,
  });

  const sessions = matchSessions.get(matchId);
  if (sessions) {
    for (const ws of sessions) {
      if (ws.readyState === 1) {
        ws.send(message);
      }
    }
  }

  publish(CHANNELS.wicket, JSON.stringify({ matchId, ballDto }));
}

function broadcastCommentary(matchId, seq, commentary) {
  const message = JSON.stringify({
    type: 'commentary',
    seq,
    commentary,
  });

  const sessions = matchSessions.get(matchId);
  if (sessions) {
    for (const ws of sessions) {
      if (ws.readyState === 1) {
        ws.send(message);
      }
    }
  }
}

function replayBalls(ws, balls) {
  for (const ball of balls) {
    const message = JSON.stringify({
      type: 'ball',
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
    });
    if (ws.readyState === 1) {
      ws.send(message);
    }
  }
}

function broadcastChat(matchId, message) {
  const json = JSON.stringify({
    type: 'chat',
    id: message.id,
    userId: message.userId,
    userName: message.userName,
    text: message.text,
    createdAt: message.createdAt,
  });

  const sessions = matchSessions.get(matchId);
  if (sessions) {
    for (const ws of sessions) {
      if (ws.readyState === 1) {
        ws.send(json);
      }
    }
  }

  publish(CHANNELS.chat, JSON.stringify({ matchId, message }));
}

function broadcastPredictionScored(matchId, innings, over, actualBucket) {
  const json = JSON.stringify({
    type: 'prediction-scored',
    innings,
    over,
    actualBucket,
  });

  const sessions = matchSessions.get(matchId);
  if (sessions) {
    for (const ws of sessions) {
      if (ws.readyState === 1) {
        ws.send(json);
      }
    }
  }

  publish(CHANNELS.prediction, JSON.stringify({ matchId, innings, over, actualBucket }));
}

module.exports = {
  initWebSocket,
  broadcastBall,
  broadcastCommentary,
  broadcastWicket,
  replayBalls,
  broadcastChat,
  broadcastPredictionScored,
  matchSessions,
  sessionLastSeq,
};
