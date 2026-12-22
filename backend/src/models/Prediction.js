const mongoose = require('mongoose');

const predictionSchema = new mongoose.Schema({
  matchId: { type: String, required: true, index: true },
  userId: { type: String, required: true, index: true },
  innings: { type: Number, required: true },
  over: { type: Number, required: true },
  bucket: { type: String, required: true, enum: ['0-5', '6-10', '11+'] },
  points: { type: Number, default: null },
  createdAt: { type: Date, default: Date.now },
}, { collection: 'predictions' });

predictionSchema.index({ matchId: 1, userId: 1, innings: 1, over: 1 }, { unique: true });

module.exports = mongoose.model('Prediction', predictionSchema);