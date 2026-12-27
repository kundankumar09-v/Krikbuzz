globalThis.__KRikbuzzRedisBus = {
  clients: [],
  clientChannels: new Map(),
  channelClients: new Map(),
};

jest.mock('ioredis', () => {
  return class FakeRedisClient {
    constructor() {
      this.status = 'connecting';
      this.handlers = new Map();
      const bus = globalThis.__KRikbuzzRedisBus;
      bus.clients.push(this);
      bus.clientChannels.set(this, new Set());
    }

    on(event, handler) {
      if (!this.handlers.has(event)) this.handlers.set(event, []);
      this.handlers.get(event).push(handler);
    }

    emit(event, ...args) {
      for (const handler of this.handlers.get(event) || []) handler(...args);
    }

    subscribe(channel, callback) {
      const bus = globalThis.__KRikbuzzRedisBus;
      bus.clientChannels.get(this).add(channel);
      if (!bus.channelClients.has(channel)) bus.channelClients.set(channel, new Set());
      bus.channelClients.get(channel).add(this);
      callback?.(null, 1);
    }

    publish(channel, message) {
      const clients = globalThis.__KRikbuzzRedisBus.channelClients.get(channel) || [];
      for (const client of clients) {
        setImmediate(() => client.emit('message', channel, message));
      }
      return Promise.resolve(clients.size);
    }

    disconnect() {
      this.status = 'end';
    }
  };
});

jest.mock('ws', () => ({
  WebSocketServer: class {
    constructor() {
      this.handlers = new Map();
    }

    on(event, handler) {
      this.handlers.set(event, handler);
    }

    listeners(event) {
      return this.handlers.has(event) ? [this.handlers.get(event)] : [];
    }
  },
}));

jest.mock('../config/jwt', () => ({ verifyToken: jest.fn() }));
jest.mock('../models/Ball', () => ({
  find: jest.fn(() => ({
    sort: () => ({ lean: () => Promise.resolve([]) }),
  })),
}));

function loadInstance(instanceId) {
  process.env.INSTANCE_ID = instanceId;
  jest.resetModules();
  const pubsub = require('../services/pubsub');
  const wsService = require('../services/wsService');
  const server = wsService.initWebSocket({});
  const newClients = globalThis.__KRikbuzzRedisBus.clients.slice(-2);
  for (const client of newClients) client.status = 'ready';
  for (const client of newClients) client.emit('ready');
  return { pubsub, wsService, server };
}

function makeSocket() {
  const handlers = new Map();
  return {
    readyState: 1,
    messages: [],
    on(event, handler) {
      handlers.set(event, handler);
    },
    emit(event) {
      handlers.get(event)?.();
    },
    send(message) {
      this.messages.push(JSON.parse(message));
    },
  };
}

async function connect(server) {
  const socket = makeSocket();
  await server.listeners('connection')[0](socket, {
    url: '/ws?matchId=demo&since=0&token=test-token',
    headers: { host: 'localhost' },
  });
  return socket;
}

test('instance A delivers a ball to its local and instance B clients exactly once', async () => {
  const originalInstanceId = process.env.INSTANCE_ID;
  const instanceA = loadInstance('scale-instance-a');
  const instanceB = loadInstance('scale-instance-b');
  const clientA = await connect(instanceA.server);
  const clientB = await connect(instanceB.server);

  instanceA.wsService.broadcastBall('demo', {
    seq: 1,
    innings: 1,
    over: 1,
    ballNumber: 1,
    isLegal: true,
    runs: 4,
    wicket: false,
  }, 'scale-ball-1');
  await new Promise((resolve) => setTimeout(resolve, 20));

  expect(clientA.messages.filter((message) => message.type === 'ball').map((message) => message.seq))
    .toEqual([1]);
  expect(clientB.messages.filter((message) => message.type === 'ball').map((message) => message.seq))
    .toEqual([1]);

  clientA.emit('close');
  clientB.emit('close');
  instanceA.pubsub.close();
  instanceB.pubsub.close();
  if (originalInstanceId === undefined) delete process.env.INSTANCE_ID;
  else process.env.INSTANCE_ID = originalInstanceId;
});
