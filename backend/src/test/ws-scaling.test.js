// Two-instance Redis / WebSocket scaling test.
//
// Two logical backend instances share a single mocked Redis bus. `jest.resetModules()`
// loads `pubsub.js` twice with different `process.env.INSTANCE_ID`, giving two
// independent pubsub instances. Because `resetModules()` recreates the mocked
// ioredis class, the shared bus (channels + instances) is backed on `globalThis` so
// both instances publish/subscribe to the same bus, mirroring real Redis.
//
// This proves:
//   1. A message published on one instance is delivered to the other exactly once
//      (cross-instance delivery, the mechanism behind WebSocket fan-out scaling).
//   2. The originating instance does NOT rebroadcast its own message back to itself
//      (no rebroadcast loop, via sourceInstance filtering in pubsub's message handler).
//
// A separate check confirms wsService.broadcastBall wraps outgoing messages with
// sourceInstance, which is what makes the dedup work.

if (!globalThis.__KB_FAKE_REDIS__) {
  globalThis.__KB_FAKE_REDIS__ = { instances: [], clientChannels: new Map(), channelClients: new Map() };
}
const BUS = globalThis.__KB_FAKE_REDIS__;

jest.mock('ioredis', () => {
  class FakeRedisClient {
    constructor(url, options) {
      this.url = url;
      this.options = options || {};
      this.status = 'connecting';
      this._handlers = {};
      const bus = globalThis.__KB_FAKE_REDIS__;
      bus.instances.push(this);
      bus.clientChannels.set(this, new Set());
    }
    on(event, handler) { this._handlers[event] = handler; }
    emit(event, ...args) {
      const handler = this._handlers[event];
      if (handler) handler(...args);
    }
    subscribe(channel, cb) {
      const bus = globalThis.__KB_FAKE_REDIS__;
      bus.clientChannels.get(this).add(channel);
      if (!bus.channelClients.has(channel)) bus.channelClients.set(channel, new Set());
      bus.channelClients.get(channel).add(this);
      this.status = 'ready';
      cb?.(null, 1);
    }
    publish(channel, message) {
      const bus = globalThis.__KB_FAKE_REDIS__;
      const clients = bus.channelClients.get(channel) || new Set();
      for (const client of clients) {
        setTimeout(() => client.emit('message', channel, message), 0);
      }
      return Promise.resolve(1);
    }
    disconnect() { this.status = 'end'; }
  }
  return FakeRedisClient;
});

function loadPubsub(instanceId) {
  process.env.INSTANCE_ID = instanceId;
  jest.resetModules();
  return require('../services/pubsub');
}

async function wait() { return new Promise((resolve) => setTimeout(resolve, 100)); }

let pubsubA, pubsubB;

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  pubsubA = loadPubsub('instance-a');
  pubsubB = loadPubsub('instance-b');
  // Mark both instances' Redis clients ready so isRedisConnected() is true.
  // instances[0..1]=instance-a's pub/sub, [2..3]=instance-b's pub/sub
  const bus = globalThis.__KB_FAKE_REDIS__;
  const [pubA, subA, pubB, subB] = bus.instances;
  for (const c of [pubA, subA, pubB, subB]) {
    c.status = 'ready';
    c.emit('ready');
  }
});

afterAll(() => {
  try { pubsubA.close(); } catch {}
  try { pubsubB.close(); } catch {}
  BUS.instances = [];
  BUS.channels = new Map();
});

test('a message published on instance A reaches instance B exactly once, with no rebroadcast loop on A', async () => {
  const receivedByA = [];
  const receivedByB = [];
  pubsubA.subscribe('krikbuzz:ball', (msg) => receivedByA.push(msg));
  pubsubB.subscribe('krikbuzz:ball', (msg) => receivedByB.push(msg));

  await pubsubA.publish('krikbuzz:ball', JSON.stringify({
    matchId: 'demo',
    ballDto: { seq: 1, innings: 1, over: 1, ballNumber: 1, runs: 4 },
    sourceInstance: pubsubA.INSTANCE_ID,
    eventId: 'ball-1',
  }));

  await wait();

  expect(receivedByA).toHaveLength(0); // no rebroadcast loop on origin
  expect(receivedByB).toHaveLength(1); // cross-instance delivery
  const parsed = JSON.parse(receivedByB[0]);
  expect(parsed.sourceInstance).toBeUndefined(); // source metadata stripped for remote
  expect(parsed.ballDto.seq).toBe(1);
});

test('a message published on instance B reaches instance A exactly once (symmetric)', async () => {
  const receivedByA = [];
  const receivedByB = [];
  pubsubA.subscribe('krikbuzz:ball', (msg) => receivedByA.push(msg));
  pubsubB.subscribe('krikbuzz:ball', (msg) => receivedByB.push(msg));

  await pubsubB.publish('krikbuzz:ball', JSON.stringify({
    matchId: 'demo',
    ballDto: { seq: 2, innings: 1, over: 1, ballNumber: 2, runs: 6, wicket: true },
    sourceInstance: pubsubB.INSTANCE_ID,
    eventId: 'ball-2',
  }));

  await wait();

  expect(receivedByB).toHaveLength(0); // no rebroadcast loop on origin
  expect(receivedByA).toHaveLength(1); // cross-instance delivery
  const parsed = JSON.parse(receivedByA[0]);
  expect(parsed.sourceInstance).toBeUndefined();
  expect(parsed.ballDto.seq).toBe(2);
});

test('wsService broadcastBall wraps the published message with sourceInstance for dedup', () => {
  // wsService uses whichever pubsub instance was loaded last (instance B here).
  const wsService = require('../services/wsService');
  const bus = globalThis.__KB_FAKE_REDIS__;
  const [, , pubB] = bus.instances; // instance-b's publisher is the 3rd client
  const published = [];
  const origPublish = pubB.publish.bind(pubB);
  pubB.publish = (channel, message) => { published.push({ channel, message }); return origPublish(channel, message); };

  const ballDto = { seq: 3, innings: 1, over: 1, ballNumber: 3, isLegal: true, runs: 1 };
  wsService.broadcastBall('demo', ballDto, 'evt-3');

  expect(published.length).toBeGreaterThan(0);
  const envelope = JSON.parse(published[0].message);
  expect(envelope.sourceInstance).toBe('instance-b');
  expect(envelope.ballDto.seq).toBe(3);
});
