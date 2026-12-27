jest.mock('ioredis', () => {
  const { EventEmitter } = jest.requireActual('events');
  return jest.fn().mockImplementation(() => {
    const client = new EventEmitter();
    client.status = 'connecting';
    client.eval = jest.fn(async (_script, _keyCount, _key, now, windowStart, limit, member) => {
      client.entries = (client.entries || []).filter((entry) => entry.timestamp > Number(windowStart));
      if (client.entries.length >= Number(limit)) return 0;
      client.entries.push({ timestamp: Number(now), member });
      return 1;
    });
    client.disconnect = jest.fn(() => {
      client.status = 'end';
    });
    return client;
  });
});

const IORedis = require('ioredis');
const originalNodeEnv = process.env.NODE_ENV;
process.env.NODE_ENV = 'development';
const rateLimiter = require('../middleware/rateLimiter');
process.env.NODE_ENV = originalNodeEnv;
const redisClient = IORedis.mock.results[0].value;

beforeEach(() => {
  redisClient.status = 'ready';
  redisClient.entries = [];
  redisClient.eval.mockClear();
  redisClient.eval.mockImplementation(async (_script, _keyCount, _key, now, windowStart, limit, member) => {
    redisClient.entries = redisClient.entries.filter((entry) => entry.timestamp > Number(windowStart));
    if (redisClient.entries.length >= Number(limit)) return 0;
    redisClient.entries.push({ timestamp: Number(now), member });
    return 1;
  });
  redisClient.emit('ready');
});

afterAll(() => {
  rateLimiter.close();
});

describe('distributed chat rate limiter', () => {
  test('allows five messages and blocks the sixth in a rolling ten-second Redis window', async () => {
    for (let index = 0; index < 5; index += 1) {
      await expect(rateLimiter.consumeMessageSlot('redis-user')).resolves.toBe(true);
    }
    await expect(rateLimiter.consumeMessageSlot('redis-user')).resolves.toBe(false);
    expect(redisClient.eval).toHaveBeenCalledTimes(6);
    expect(redisClient.eval.mock.calls[0][0]).toContain('ZREMRANGEBYSCORE');
  });

  test('falls back to the same five-per-ten-second limit when Redis fails', async () => {
    redisClient.eval.mockRejectedValueOnce(new Error('Redis unavailable'));
    await expect(rateLimiter.consumeMessageSlot('fallback-user')).resolves.toBe(true);

    for (let index = 1; index < 5; index += 1) {
      await expect(rateLimiter.consumeMessageSlot('fallback-user')).resolves.toBe(true);
    }
    await expect(rateLimiter.consumeMessageSlot('fallback-user')).resolves.toBe(false);
  });

  test('expires in-memory fallback messages after ten seconds', async () => {
    redisClient.emit('close');
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    try {
      for (let index = 0; index < 5; index += 1) {
        await expect(rateLimiter.consumeMessageSlot('window-user')).resolves.toBe(true);
      }
      await expect(rateLimiter.consumeMessageSlot('window-user')).resolves.toBe(false);
      now.mockReturnValue(11000);
      await expect(rateLimiter.consumeMessageSlot('window-user')).resolves.toBe(true);
    } finally {
      now.mockRestore();
    }
  });
});