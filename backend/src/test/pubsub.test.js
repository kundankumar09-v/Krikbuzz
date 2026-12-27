jest.mock('ioredis', () => {
  const { EventEmitter } = jest.requireActual('events');
  return jest.fn().mockImplementation((url, options) => {
    const client = new EventEmitter();
    client.url = url;
    client.options = options;
    client.status = 'connecting';
    client.subscribe = jest.fn((channel, callback) => callback?.(null, 1));
    client.publish = jest.fn().mockResolvedValue(1);
    client.disconnect = jest.fn(() => {
      client.status = 'end';
    });
    return client;
  });
});

const IORedis = require('ioredis');
const pubsub = require('../services/pubsub');
const [publisher, subscriber] = IORedis.mock.results.map((result) => result.value);

afterAll(() => {
  pubsub.close();
});

test('registers channels before Redis is ready and subscribes when it connects', () => {
  const handler = jest.fn();
  pubsub.subscribe('test:channel', handler);

  expect(subscriber.subscribe).not.toHaveBeenCalled();

  publisher.status = 'ready';
  publisher.emit('ready');
  subscriber.status = 'ready';
  subscriber.emit('ready');

  expect(pubsub.isRedisConnected()).toBe(true);
  expect(subscriber.subscribe).toHaveBeenCalledWith('test:channel', expect.any(Function));
  expect(publisher.options.retryStrategy(1)).toBe(250);
  expect(publisher.options.retryStrategy(100)).toBe(5000);
  expect(publisher.options.retryStrategy(101)).toBe(5000);
});

test('filters self-published messages and removes source metadata from remote messages', () => {
  const handler = jest.fn();
  pubsub.subscribe('test:channel', handler);

  subscriber.emit('message', 'test:channel', JSON.stringify({
    event: 'remote',
    sourceInstance: 'another-instance',
  }));
  expect(handler).toHaveBeenCalledWith(JSON.stringify({ event: 'remote' }));

  subscriber.emit('message', 'test:channel', JSON.stringify({
    event: 'self',
    sourceInstance: pubsub.INSTANCE_ID,
  }));
  expect(handler).toHaveBeenCalledTimes(1);
});

test('awaits Redis publish and reports command failures without rejecting callers', async () => {
  publisher.status = 'ready';
  subscriber.status = 'ready';
  publisher.emit('ready');
  subscriber.emit('ready');
  publisher.publish.mockRejectedValueOnce(new Error('publish failed'));

  await expect(pubsub.publish('test:channel', 'payload')).resolves.toBe(false);
  publisher.publish.mockResolvedValueOnce(1);
  await expect(pubsub.publish('test:channel', 'payload')).resolves.toBe(true);
});
