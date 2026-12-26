const IORedis = require('ioredis');
const crypto = require('crypto');

const MAX_MESSAGES = 5;
const WINDOW_MS = 10000;

const REDIS_CONSUME_SCRIPT = `
  redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[2])
  local count = redis.call('ZCARD', KEYS[1])
  if count >= tonumber(ARGV[3]) then
    redis.call('EXPIRE', KEYS[1], ARGV[5])
    return 0
  end
  redis.call('ZADD', KEYS[1], ARGV[1], ARGV[4])
  redis.call('EXPIRE', KEYS[1], ARGV[5])
  return 1
`;

let redisClient = null;
let useMemoryFallback = true;
const userMessageTimestamps = new Map();

if (process.env.REDIS_URL) {
try {
  const REDIS_URL = process.env.REDIS_URL;
  redisClient = new IORedis(REDIS_URL, {
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    retryStrategy: (attempt) => Math.min(attempt * 250, 5000),
  });

  redisClient.on('error', (err) => {
    if (!useMemoryFallback) {
      console.warn('Redis rate limiter error, falling back to in-memory:', err.message);
    }
    useMemoryFallback = true;
  });

  redisClient.on('ready', () => {
    useMemoryFallback = false;
  });

  redisClient.on('close', () => {
    useMemoryFallback = true;
  });
} catch (err) {
  useMemoryFallback = true;
}
}

function isRedisReady() {
  if (!redisClient || redisClient.status !== 'ready') {
    useMemoryFallback = true;
    return false;
  }
  return !useMemoryFallback;
}

function getValidTimestamps(userId, nowTime) {
  const timestamps = userMessageTimestamps.get(userId) || [];
  const valid = timestamps.filter(timestamp => nowTime - timestamp < WINDOW_MS);
  userMessageTimestamps.set(userId, valid);
  return valid;
}

function cleanMemoryMap(nowTime) {
  if (userMessageTimestamps.size > 10000) {
    for (const [userId, timestamps] of userMessageTimestamps.entries()) {
      if (timestamps.length === 0 || nowTime - timestamps[timestamps.length - 1] > WINDOW_MS * 10) {
        userMessageTimestamps.delete(userId);
      }
    }
  }
}

function recordMessageMemory(userId, nowTime = Date.now()) {
  const timestamps = getValidTimestamps(userId, nowTime);
  timestamps.push(nowTime);
  cleanMemoryMap(nowTime);
}

function consumeMessageSlotMemory(userId) {
  const nowTime = Date.now();
  const timestamps = getValidTimestamps(userId, nowTime);
  if (timestamps.length >= MAX_MESSAGES) return false;
  timestamps.push(nowTime);
  cleanMemoryMap(nowTime);
  return true;
}

async function consumeMessageSlot(userId) {
  if (!isRedisReady()) return consumeMessageSlotMemory(userId);
  const key = `rate:chat:${userId}`;
  const nowTime = Date.now();

  try {
    const allowed = await redisClient.eval(
      REDIS_CONSUME_SCRIPT,
      1,
      key,
      nowTime,
      nowTime - WINDOW_MS,
      MAX_MESSAGES,
      `${nowTime}:${process.pid}:${crypto.randomBytes(8).toString('hex')}`,
      Math.ceil(WINDOW_MS / 1000) + 1
    );
    return Number(allowed) === 1;
  } catch (err) {
    console.warn('Redis rate limiting failed, falling back to in-memory:', err.message);
    useMemoryFallback = true;
    return consumeMessageSlotMemory(userId);
  }
}

async function isRateLimited(userId) {
  if (!isRedisReady()) {
    return getValidTimestamps(userId, Date.now()).length >= MAX_MESSAGES;
  }

  const key = `rate:chat:${userId}`;
  const nowTime = Date.now();
  try {
    await redisClient.zremrangebyscore(key, 0, nowTime - WINDOW_MS);
    return await redisClient.zcard(key) >= MAX_MESSAGES;
  } catch (err) {
    useMemoryFallback = true;
    return getValidTimestamps(userId, nowTime).length >= MAX_MESSAGES;
  }
}

async function recordMessage(userId) {
  if (!isRedisReady()) {
    recordMessageMemory(userId);
    return;
  }

  const key = `rate:chat:${userId}`;
  const nowTime = Date.now();
  try {
    await redisClient.zadd(
      key,
      nowTime,
      `${nowTime}:${process.pid}:${crypto.randomBytes(8).toString('hex')}`
    );
    await redisClient.zremrangebyscore(key, 0, nowTime - WINDOW_MS);
    await redisClient.expire(key, Math.ceil(WINDOW_MS / 1000) + 1);
  } catch (err) {
    useMemoryFallback = true;
    recordMessageMemory(userId, nowTime);
  }
}

async function getMessageCount(userId) {
  if (!isRedisReady()) return getValidTimestamps(userId, Date.now()).length;

  const key = `rate:chat:${userId}`;
  const nowTime = Date.now();
  try {
    await redisClient.zremrangebyscore(key, 0, nowTime - WINDOW_MS);
    return await redisClient.zcard(key);
  } catch (err) {
    useMemoryFallback = true;
    return getValidTimestamps(userId, nowTime).length;
  }
}

function close() {
  useMemoryFallback = true;
  if (redisClient && redisClient.status !== 'end') {
    redisClient.disconnect();
  }
}

async function rateLimitChat(req, res, next) {
  let allowed;
  try {
    allowed = await consumeMessageSlot(req.user._id.toString());
  } catch (err) {
    console.error('Rate limit error:', err);
    return next();
  }
  if (!allowed) return res.status(429).json({ error: 'Rate limit exceeded. Max 5 messages per 10 seconds.' });
  return next();
}

module.exports = {
  consumeMessageSlot,
  isRateLimited,
  recordMessage,
  rateLimitChat,
  getMessageCount,
  MAX_MESSAGES,
  WINDOW_MS,
  useRedis: () => !useMemoryFallback,
  close,
};