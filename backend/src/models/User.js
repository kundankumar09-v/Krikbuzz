const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  name: { type: String, required: true, trim: true },
  role: { type: String, enum: ['FAN', 'ADMIN'], default: 'FAN' },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('User', userSchema);