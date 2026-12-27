const mongoose = require('mongoose');

async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return;
  }
  const uri = (process.env.MONGODB_URI || 'mongodb://localhost:27017/krikbuzz').trim();
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
  });
  console.log('MongoDB connected');
}

module.exports = { connectDB };
