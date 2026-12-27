jest.mock('ws', () => {
  const { EventEmitter } = jest.requireActual('events');
  return {
    WebSocketServer: class extends EventEmitter {
      constructor() {
        super();
      }
    },
  };
});

jest.mock('../config/jwt', () => ({ verifyToken: jest.fn() }));
jest.mock('../models/Ball', () => ({ find: jest.fn() }));
jest.mock('../services/pubsub', () => ({
  publish: jest.fn(),
  subscribe: jest.fn(),
  isRedisConnected: jest.fn(() => false),
  INSTANCE_ID: 'ws-ordering-test',
}));

const Ball = require('../models/Ball');
const { initWebSocket, broadcastBall } = require('../services/wsService');

function makeBall(seq) {
  return {
    seq,
    innings: 1,
    over: 1,
    ballNumber: seq,
    isLegal: true,
    runs: seq,
    wicket: false,
  };
}

function makeSocket() {
  const { EventEmitter } = require('events');
  const socket = new EventEmitter();
  socket.readyState = 1;
  socket.messages = [];
  socket.send = (message) => socket.messages.push(JSON.parse(message));
  return socket;
}

function connectionHandler(server) {
  return server.listeners('connection')[0];
}

function ballQuery(result) {
  return { sort: () => ({ lean: () => result }) };
}

test('replay and live events arriving during replay are merged in sequence without duplicates', async () => {
  let resolveReplay;
  Ball.find.mockReturnValueOnce(ballQuery(new Promise((resolve) => {
    resolveReplay = resolve;
  })));

  const server = initWebSocket({});
  const socket = makeSocket();
  const connected = connectionHandler(server)(socket, {
    url: '/ws?matchId=demo&since=0&token=valid',
    headers: { host: 'localhost' },
  });

  broadcastBall('demo', makeBall(2));
  broadcastBall('demo', makeBall(3));
  resolveReplay([makeBall(1), makeBall(2)]);
  await connected;

  expect(socket.messages.filter((message) => message.type === 'ball').map((message) => message.seq))
    .toEqual([1, 2, 3]);
  socket.emit('close');
});

test('a live sequence gap is filled from persisted balls and repeated events are suppressed', async () => {
  Ball.find
    .mockReturnValueOnce(ballQuery(Promise.resolve([])))
    .mockReturnValueOnce(ballQuery(Promise.resolve([makeBall(1)])));

  const server = initWebSocket({});
  const socket = makeSocket();
  await connectionHandler(server)(socket, {
    url: '/ws?matchId=demo&since=0&token=valid',
    headers: { host: 'localhost' },
  });

  broadcastBall('demo', makeBall(2));
  broadcastBall('demo', makeBall(2));
  await new Promise((resolve) => setImmediate(resolve));

  expect(socket.messages.filter((message) => message.type === 'ball').map((message) => message.seq))
    .toEqual([1, 2]);
  socket.emit('close');
});

test('fans out one ball to 50 connected clients in under one second', async () => {
  Ball.find.mockReturnValue(ballQuery(Promise.resolve([])));
  const server = initWebSocket({});
  const connect = connectionHandler(server);
  const sockets = Array.from({ length: 50 }, makeSocket);

  await Promise.all(sockets.map((socket) => connect(socket, {
    url: '/ws?matchId=demo&since=0&token=valid',
    headers: { host: 'localhost' },
  })));

  const startedAt = Date.now();
  broadcastBall('demo', makeBall(1));
  const elapsedMs = Date.now() - startedAt;

  expect(elapsedMs).toBeLessThan(1000);
  for (const socket of sockets) {
    expect(socket.messages.filter((message) => message.type === 'ball').map((message) => message.seq))
      .toEqual([1]);
    socket.emit('close');
  }
});
