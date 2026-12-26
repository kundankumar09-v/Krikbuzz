const request = require('supertest');
const express = require('express');

let app;

beforeAll(() => {
  const healthRouter = require('../routes/health');
  app = express();
  app.use('/api/health', healthRouter);
});

afterAll(() => {
  require('../middleware/rateLimiter').close();
  require('../services/pubsub').close();
});

test('GET /api/health reports service and Redis states', async () => {
  const res = await request(app).get('/api/health');
  expect(res.status).toBe(200);
  expect(res.body.status).toBe('ok');
  expect(['connected', 'disconnected']).toContain(res.body.redis.pubsub);
  expect(['redis', 'in-memory']).toContain(res.body.redis.chatRateLimiter);
});
