const IORedis = require('ioredis');

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

let pubClient = null;
let subClient = null;
let redisReady = false;

try {
  pubClient = new IORedis(REDIS_URL, {
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    retryStrategy: () => null, // don't auto-reconnect; fail fast
  });
  subClient = new IORedis(REDIS_URL, {
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    retryStrategy: () => null,
  });

  pubClient.on('connect', () => {
    redisReady = true;
    console.log('Redis pub/sub connected (scaling enabled)');
  });
  pubClient.on('error', () => {
    redisReady = false;
  });
  subClient.on('error', () => { /* subscriber errors are non-fatal */ });
} catch (err) {
  console.log('Redis unavailable — falling back to in-memory pub/sub only');
}

/**
 * Publish a message to a Redis channel so other backend instances can fan out.
 * Fire-and-forget: never blocks the request path.
 */
async function publish(channel, message) {
  if (!redisReady || !pubClient) return;
  try {
    // fire-and-forget; don't await in hot paths
    pubClient.publish(channel, message);
  } catch (err) {
    // ignore; fall back to local broadcast only
  }
}

/**
 * Subscribe to a Redis channel. Messages from other instances are passed to handler.
 */
function subscribe(channel, handler) {
  if (!subClient) return;
  subClient.subscribe(channel, (err) => {
    if (err) return;
    subClient.on('message', (receivedChannel, msg) => {
      if (receivedChannel === channel) {
        try { handler(msg); } catch {}
      }
    });
  });
}

module.exports = { publish, subscribe, redisReady };
