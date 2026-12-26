const IORedis = require('ioredis');

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

let pubClient = null;
let subClient = null;
let redisReady = false;
let closed = false;
let cleanupInterval;
const connectionState = { connected: false };
const INSTANCE_ID = 'instance-' + Math.random().toString(36).substr(2, 9);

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

/** Check if Redis is connected */
function isRedisConnected() {
  return redisReady;
}

/** Get Redis connection status */
function getRedisStatus() {
  return {
    connected: redisReady,
    url: REDIS_URL,
  };
}

/** Close the Redis connections */
function close() {
  closed = true;
  clearInterval(cleanupInterval);
  connectionState.connected = false;
  if (pubClient && pubClient.status !== 'end') pubClient.disconnect();
  if (subClient && subClient.status !== 'end') subClient.disconnect();
}

module.exports = {
  publish,
  subscribe,
  isRedisConnected,
  getRedisStatus,
  redisReady,
  INSTANCE_ID,
  close,
};
