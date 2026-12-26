const express = require('express');
const router = express.Router();
const { getRedisStatus } = require('../services/pubsub');
const { useRedis } = require('../middleware/rateLimiter');

router.get('/', (req, res) => {
  const redis = getRedisStatus();
  res.json({
    status: 'ok',
    redis: {
      pubsub: redis.connected ? 'connected' : 'disconnected',
      publisher: redis.publisher,
      subscriber: redis.subscriber,
      chatRateLimiter: useRedis() ? 'redis' : 'in-memory',
    },
  });
});

module.exports = router;