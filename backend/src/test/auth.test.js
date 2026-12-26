const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const express = require('express');
const bcrypt = require('bcryptjs');

let app;
let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ instance: { port: 0, launchTimeout: 30000 } });
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET = 'test-secret-key-min-32-chars-long';
  await mongoose.connect(process.env.MONGODB_URI);

  const User = require('../models/User');
  const authRouter = require('../routes/auth');
  app = express();
  app.use(express.json());
  app.use('/api/auth', authRouter);
});

afterAll(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
  if (mongod) {
    await mongod.stop();
  }
});

test('POST /api/auth/signup creates user', async () => {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({ email: 'fan@test.com', password: 'password123', name: 'Test Fan' });
  expect(res.status).toBe(200);
  expect(res.body.token).toBeDefined();
  expect(res.body.user.email).toBe('fan@test.com');
  expect(res.body.user.role).toBe('FAN');
});

test('POST /api/auth/signup rejects duplicate email', async () => {
  const res1 = await request(app)
    .post('/api/auth/signup')
    .send({ email: 'dup@test.com', password: 'password123', name: 'Dup' });
  expect(res1.status).toBe(200);

  const res2 = await request(app)
    .post('/api/auth/signup')
    .send({ email: 'dup@test.com', password: 'password123', name: 'Dup' });
  expect(res2.status).toBe(400);
});

test('POST /api/auth/login returns token', async () => {
  await request(app)
    .post('/api/auth/signup')
    .send({ email: 'login@test.com', password: 'password123', name: 'Login User' });

  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: 'login@test.com', password: 'password123' });
  expect(res.status).toBe(200);
  expect(res.body.token).toBeDefined();
});

test('POST /api/auth/login rejects wrong password', async () => {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: 'login@test.com', password: 'wrongpassword' });
  expect(res.status).toBe(401);
});