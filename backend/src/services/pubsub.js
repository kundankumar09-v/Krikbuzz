const IORedis = require('ioredis');

// Redis is optional locally: without it the app remains a single-instance demo.
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const INSTANCE_ID = process.env.INSTANCE_ID || `instance-${process.pid}-${Date.now()}`;
const isProduction = process.env.NODE_ENV === 'production';
const requested = new Map();
let pubClient;
let subClient;
let closed = false;
let redisReady = false;
let unavailableLogged = false;

function retryStrategy(attempt) {
  // A developer without Redis should get one useful warning, not an endless
  // stream of ioredis errors. Production retries slowly after an outage.
  if (!isProduction && process.env.NODE_ENV !== 'test') return null;
  return Math.min(attempt * 250, 5000);
}

function markUnavailable(err) {
  redisReady = false;
  if (!closed && !unavailableLogged) {
    console.warn(`Redis unavailable; using local-only realtime features (${err?.code || err?.message || 'connection failed'}).`);
    unavailableLogged = true;
  }
}

function flushSubscriptions() {
  if (!subClient || subClient.status !== 'ready') return;
  for (const channel of requested.keys()) {
    subClient.subscribe(channel, (err) => { if (err) markUnavailable(err); });
  }
}

function onMessage(channel, raw) {
  const handlers = requested.get(channel);
  if (!handlers) return;
  let message = raw;
  try {
    const envelope = JSON.parse(raw);
    if (envelope.sourceInstance === INSTANCE_ID) return;
    delete envelope.sourceInstance;
    message = JSON.stringify(envelope);
  } catch {
    // Forward non-JSON payloads unchanged.
  }
  for (const handler of handlers) {
    try { handler(message); } catch (err) { console.error(`Pub/sub handler failed for ${channel}:`, err.message); }
  }
}

try {
  const options = { connectTimeout: 2000, maxRetriesPerRequest: 1, retryStrategy, lazyConnect: false };
  pubClient = new IORedis(REDIS_URL, options);
  subClient = new IORedis(REDIS_URL, options);
  // ioredis emits Error events; listeners prevent the unhandled-error flood.
  pubClient.on('error', markUnavailable);
  subClient.on('error', markUnavailable);
  pubClient.on('ready', () => { redisReady = subClient?.status === 'ready'; unavailableLogged = false; });
  subClient.on('ready', () => { redisReady = pubClient?.status === 'ready'; unavailableLogged = false; flushSubscriptions(); });
  pubClient.on('close', () => { redisReady = false; });
  subClient.on('close', () => { redisReady = false; });
  subClient.on('message', onMessage);
} catch (err) {
  markUnavailable(err);
}

function subscribe(channel, handler) {
  if (closed) return () => {};
  if (!requested.has(channel)) requested.set(channel, new Set());
  requested.get(channel).add(handler);
  flushSubscriptions();
  return () => {
    const handlers = requested.get(channel);
    if (!handlers) return;
    handlers.delete(handler);
    if (handlers.size === 0) requested.delete(channel);
  };
}

async function publish(channel, message) {
  if (!isRedisConnected()) return false;
  try {
    await pubClient.publish(channel, message);
    return true;
  } catch (err) {
    // A single publish can fail while the connection itself remains usable;
    // preserve readiness so the next delivery can recover.
    console.warn(`Redis publish failed (${err.message}); delivery stayed local.`);
    return false;
  }
}

function isRedisConnected() {
  return Boolean(redisReady && pubClient?.status === 'ready' && subClient?.status === 'ready');
}

function getRedisStatus() {
  return {
    connected: isRedisConnected(),
    publisher: pubClient?.status || 'unavailable',
    subscriber: subClient?.status || 'unavailable',
    url: REDIS_URL,
  };
}
function maybeFireQueuedSubscribers() { flushSubscriptions(); }

function close() {
  closed = true;
  redisReady = false;
  requested.clear();
  if (pubClient && pubClient.status !== 'end') pubClient.disconnect();
  if (subClient && subClient.status !== 'end') subClient.disconnect();
}

module.exports = { publish, subscribe, isRedisConnected, getRedisStatus, get redisReady() { return isRedisConnected(); }, INSTANCE_ID, close, maybeFireQueuedSubscribers };
