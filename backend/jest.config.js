module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src/test'],
  testMatch: ['**/*.test.js'],
  // mongodb-memory-server must download a ~600MB mongod binary on first run,
  // which can exceed the default 5s hook timeout on slow networks.
  testTimeout: 120000,
};