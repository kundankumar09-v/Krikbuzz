const { WebSocketServer } = require('ws');
const Ball = require('../models/Ball');
const { verifyToken } = require('../config/jwt');
const { publish, subscribe, isRedisConnected, INSTANCE_ID } = require('./pubsub');

const matchSessions = new Map(); // matchId -> Set of WebSocket connections
const sessionMatch = new Map();  // WebSocket -> matchId
const sessionLastSeq = new Map(); // WebSocket -> last seq
const replayBuffers = new Map(); // WebSocket -> balls broadcast while replay is in progress
const ballQueues = new Map(); // WebSocket -> balls waiting for ordered delivery
const ballDrains = new Set();

// Redis channels for cross-instance WebSocket scaling
const CHANNELS = {
  ball: 'krikbuzz:ball',
  ballProvider: 'krikbuzz:ball:provider',
  chat: 'krikbuzz:chat',
  prediction: 'krikbuzz:prediction',
  wicket: 'krikbuzz:wicket',
  correction: 'krikbuzz:correction',
};

function initWebSocket(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  // Register subscriptions even before Redis is ready so they attach on reconnect.
    subscribe(CHANNELS.ball, (msg) => {
      try {
        const { matchId, ballDto, eventId } = JSON.parse(msg);
        // Don't rebroadcast our own messages
        if (matchId && ballDto) {
          const sessions = matchSessions.get(matchId);
          if (sessions) {
            for (const ws of sessions) {
              queueBall(ws, ballDto);
            }
          }
        }
      } catch {}
    });
    subscribe(CHANNELS.ballProvider, (msg) => {
      try {
        const { matchId, ballDto, eventId, sourceInstance } = JSON.parse(msg);
        // Source instance filtering is handled by pubsub.onMessage (skips own instance)
        // Only forward if this is not our own instance's message
        if (matchId && ballDto && sourceInstance !== INSTANCE_ID) {
          const sessions = matchSessions.get(matchId);
          if (sessions) {
            for (const ws of sessions) {
              queueBall(ws, ballDto);
            }
          }
        }
      } catch {}
    });
    subscribe(CHANNELS.chat, (msg) => {
      try {
        const { matchId, message } = JSON.parse(msg);
        if (matchId && message) {
          const json = JSON.stringify({
            type: 'chat',
            matchId,
            id: message.id,
            userId: message.userId,
            userName: message.userName,
            text: message.text,
            createdAt: message.createdAt,
          });
          const sessions = matchSessions.get(matchId);
          if (sessions) {
            for (const ws of sessions) {
              if (ws.readyState === 1) ws.send(json);
            }
          }
        }
      } catch {}
    });
    subscribe(CHANNELS.prediction, (msg) => {
      try {
        const { matchId, innings, over, actualBucket } = JSON.parse(msg);
        if (matchId) {
          const json = JSON.stringify({
            type: 'prediction-scored',
            innings,
            over,
            actualBucket,
          });
          const sessions = matchSessions.get(matchId);
          if (sessions) {
            for (const ws of sessions) {
              if (ws.readyState === 1) ws.send(json);
            }
          }
        }
      } catch {}
    });
    subscribe(CHANNELS.wicket, (msg) => {
      try {
        const { matchId, ballDto, eventId } = JSON.parse(msg);
        if (matchId && ballDto) {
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
              if (ws.readyState === 1) ws.send(message);
            }
          }
        }
      } catch {}
    });
    subscribe(CHANNELS.correction, (msg) => {
      try {
        const { matchId, correction } = JSON.parse(msg);
        if (matchId && correction) {
          broadcastCorrection(matchId, correction);
        }
      } catch {}
    });
  console.log('WebSocket Redis subscriptions registered');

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
    replayBuffers.set(ws, []);
    ballQueues.set(ws, new Map());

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

    // Stage both the database replay and any events received during its query,
    // then drain them together so live events cannot overtake replayed balls.
    let missedBalls = [];
    if (sinceParam !== null && sinceParam !== undefined) {
      try {
        missedBalls = await Ball.find({ matchId, seq: { $gt: since } }).sort({ seq: 1 }).lean();
      } catch (err) {
        console.error('WS replay error:', err);
      }
    }

    const queue = ballQueues.get(ws);
    if (!queue) return;
    for (const ball of missedBalls) queue.set(ball.seq, ball);
    const buffered = replayBuffers.get(ws) || [];
    replayBuffers.delete(ws);
    for (const ball of buffered) queue.set(ball.seq, ball);
    drainBallQueue(ws, matchId);
  });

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
  replayBuffers.delete(ws);
  ballQueues.delete(ws);
}

function ballMessage(ballDto, eventId = null) {
  return JSON.stringify({
    type: 'ball', seq: ballDto.seq, innings: ballDto.innings, over: ballDto.over,
    ballNumber: ballDto.ballNumber, isLegal: ballDto.isLegal, runs: ballDto.runs,
    wicket: ballDto.wicket, batsman: ballDto.batsman, bowler: ballDto.bowler,
    commentary: ballDto.commentary, createdAt: ballDto.createdAt,
    eventId,
  });
}

function sendBall(ws, ballDto) {
  const lastSeq = sessionLastSeq.get(ws) || 0;
  if (ws.readyState === 1 && Number(ballDto.seq) > lastSeq) {
    ws.send(ballMessage(ballDto));
    sessionLastSeq.set(ws, ballDto.seq);
  }
}

function queueBall(ws, ballDto) {
  const replayBuffer = replayBuffers.get(ws);
  if (replayBuffer) {
    replayBuffer.push(ballDto);
    return;
  }

  const queue = ballQueues.get(ws);
  if (!queue || !Number.isInteger(Number(ballDto.seq))) return;
  const lastSeq = sessionLastSeq.get(ws) || 0;
  if (Number(ballDto.seq) <= lastSeq || queue.has(Number(ballDto.seq))) return;
  queue.set(Number(ballDto.seq), ballDto);
  const matchId = sessionMatch.get(ws);
  if (matchId) drainBallQueue(ws, matchId);
}

async function drainBallQueue(ws, matchId) {
  if (ballDrains.has(ws)) return;
  ballDrains.add(ws);
  try {
    const queue = ballQueues.get(ws);
    while (queue && ws.readyState === 1 && queue.size > 0) {
      const lastSeq = sessionLastSeq.get(ws) || 0;
      for (const seq of queue.keys()) {
        if (seq <= lastSeq) queue.delete(seq);
      }
      if (queue.size === 0) break;

      const nextSeq = lastSeq + 1;
      if (!queue.has(nextSeq)) {
        const firstQueuedSeq = Math.min(...queue.keys());
        if (firstQueuedSeq <= nextSeq) continue;
        const missingBalls = await Ball.find({
          matchId,
          seq: { $gt: lastSeq, $lt: firstQueuedSeq },
        }).sort({ seq: 1 }).lean();
        for (const ball of missingBalls) queue.set(ball.seq, ball);
        if (!queue.has(nextSeq)) break;
      }

      const nextBall = queue.get(nextSeq);
      queue.delete(nextSeq);
      sendBall(ws, nextBall);
    }
  } catch (err) {
    console.error('WS ordered delivery error:', err);
  } finally {
    ballDrains.delete(ws);
  }
}

function broadcastBall(matchId, ballDto, eventId = null) {
  const sessions = matchSessions.get(matchId);
  if (sessions) {
    for (const ws of sessions) {
      queueBall(ws, ballDto);
    }
  }

  // Wrap message to prevent rebroadcast loops
  const wrappedMessage = JSON.stringify({
    matchId,
    ballDto,
    sourceInstance: INSTANCE_ID,
    eventId: eventId || `ball-${Date.now()}-${Math.random()}`,
  });

  if (isRedisConnected()) {
    publish(CHANNELS.ball, wrappedMessage);
  }
}

function broadcastWicket(matchId, ballDto, eventId = null) {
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
    eventId: eventId || `wicket-${Date.now()}-${Math.random()}`,
  });

  const sessions = matchSessions.get(matchId);
  if (sessions) {
    for (const ws of sessions) {
      if (ws.readyState === 1) {
        ws.send(message);
      }
    }
  }

  const wrappedMessage = JSON.stringify({
    matchId,
    ballDto,
    sourceInstance: INSTANCE_ID,
    eventId: eventId || `wicket-${Date.now()}-${Math.random()}`,
  });

  if (isRedisConnected()) {
    publish(CHANNELS.wicket, wrappedMessage);
  }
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
    queueBall(ws, ball);
  }
}

function broadcastChat(matchId, message) {
  const json = JSON.stringify({
    type: 'chat',
    matchId,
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

  const wrappedMessage = JSON.stringify({ matchId, message, sourceInstance: INSTANCE_ID });

  if (isRedisConnected()) {
    publish(CHANNELS.chat, wrappedMessage);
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

  const wrappedMessage = JSON.stringify({
    matchId,
    innings,
    over,
    actualBucket,
    sourceInstance: INSTANCE_ID,
  });

  if (isRedisConnected()) {
    publish(CHANNELS.prediction, wrappedMessage);
  }
}

/**
 * Broadcast a ball correction event to all clients in a match.
 * Used when provider data needs correction (e.g., score updates, wicket overturns).
 */
function broadcastCorrection(matchId, correction) {
  const message = JSON.stringify({
    type: 'ball-correction',
    seq: correction.seq,
    reason: correction.reason || 'score-correction',
    correction: correction.correction || {},
    timestamp: correction.timestamp || Date.now(),
  });

  const sessions = matchSessions.get(matchId);
  if (sessions) {
    for (const ws of sessions) {
      if (ws.readyState === 1) {
        ws.send(message);
      }
    }
  }

  if (isRedisConnected()) {
    publish(CHANNELS.correction, JSON.stringify({ matchId, correction, sourceInstance: INSTANCE_ID }));
  }
}

module.exports = {
  initWebSocket,
  broadcastBall,
  broadcastCommentary,
  broadcastWicket,
  replayBalls,
  broadcastChat,
  broadcastPredictionScored,
  broadcastCorrection,
  matchSessions,
  sessionLastSeq,
  replayBuffers,
  ballQueues,
};
