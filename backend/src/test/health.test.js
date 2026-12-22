const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const express = require('express');

let app;
let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET = 'test-secret-key-min-32-chars-long';
  await mongoose.connect(process.env.MONGODB_URI);

  const healthRouter = require('../src/routes/health');
  app = express();
  app.use('/api/health', healthRouter);
});

afterAll(async () => {
  await mongoose.connection.close();
  await mongod.stop();
});

test('GET /api/health returns status ok', async () => {
  const res = await request(app).get('/api/health');
  expect(res.status).toBe(200);
  expect(res.body.status).toBe('ok');
});