const { WebSocketServer } = require('ws');

const matchSessions = new Map(); // matchId -> Set of WebSocket connections
const sessionMatch = new Map();  // WebSocket -> matchId
const sessionLastSeq = new Map(); // WebSocket -> last seq

function initWebSocket(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const matchId = url.searchParams.get('matchId');
    const sinceParam = url.searchParams.get('since');
    const token = url.searchParams.get('token');

    if (!matchId) {
      ws.close(4000, 'matchId required');
      return;
    }

    // Register session
    if (!matchSessions.has(matchId)) {
      matchSessions.set(matchId, new Set());
    }
    matchSessions.get(matchId).add(ws);
    sessionMatch.set(ws, matchId);

    const since = sinceParam ? parseInt(sinceParam) : 0;

    // Track last seq for replay
    sessionLastSeq.set(ws, since);

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' }));
        }
      } catch (e) {
        // Ignore malformed messages
      }
    });

    ws.on('close', () => {
      removeSession(ws);
    });

    ws.on('error', () => {
      removeSession(ws);
    });

    // Replay will be handled by the route handler calling replayBalls directly
    ws.send(JSON.stringify({ type: 'connected', matchId, since }));
  });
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
  });

  const sessions = matchSessions.get(matchId);
  if (sessions) {
    for (const ws of sessions) {
      if (ws.readyState === 1) { // WebSocket.OPEN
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
    });
    if (ws.readyState === 1) {
      ws.send(message);
    }
  }
}

function broadcastChat(matchId, message) {
  const json = JSON.stringify({
    type: 'chat',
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
}

module.exports = {
  initWebSocket,
  broadcastBall,
  replayBalls,
  broadcastChat,
  broadcastPredictionScored,
  matchSessions,
  sessionLastSeq,
};