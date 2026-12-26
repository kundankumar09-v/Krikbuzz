const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ instance: { port: 0, launchTimeout: 30000 } });
  const uri = mongod.getUri();
  process.env.MONGODB_URI = uri;
  await mongoose.connect(uri);
});

afterAll(async () => {
  // Close the Redis pub/sub client so Jest exits cleanly (no leaked handles).
  try {
    const pubsub = require('../services/pubsub');
    if (pubsub && typeof pubsub.close === 'function') pubsub.close();
  } catch {}
  try {
    const rateLimiter = require('../middleware/rateLimiter');
    if (rateLimiter && typeof rateLimiter.close === 'function') rateLimiter.close();
  } catch {}

  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
  await mongod.stop();
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
});
