const mongoose = require('mongoose');

const matchCounterSchema = new mongoose.Schema({
  matchId: { type: String, required: true, unique: true, index: true },
  seq: { type: Number, required: true, default: 0 },
}, { collection: 'match_counters' });

/**
 * Atomically increment and return the next sequence number for a match.
 * This uses MongoDB's findAndModify with $inc which is atomic across
 * concurrent requests and multiple Node instances.
 * @param {string} matchId - The match identifier
 * @returns {Promise<number>} - The next sequence number
 */
async function getNextSequence(matchId) {
  try {
    await this.init();
    const counter = await this.findOneAndUpdate(
      { matchId },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    ).lean();
    return counter.seq;
  } catch (err) {
    console.error('Sequence increment error:', err);
    throw err;
  }
}

matchCounterSchema.statics.getNextSequence = getNextSequence;

module.exports = mongoose.model('MatchCounter', matchCounterSchema);