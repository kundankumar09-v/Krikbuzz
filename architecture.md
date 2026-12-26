# Krikbuzz Live Backend Architecture

## Overview
Krikbuzz Live is a MERN stack application for live cricket match coverage with real-time updates via WebSocket and Redis pub/sub.

## Architecture Components

### 1. **Service Layer**
- `src/services/pubsub.js` - Redis-based publish/subscribe mechanism
  - Uses IORedis for Redis connectivity
  - Supports test mode (`NODE_ENV=test`) with mocked Redis clients
  - Conditional initialization: Redis clients only created in non-test mode
  - `close()` function ensures clean disconnection of all Redis clients
  - `maybeFireQueuedSubscribers()` for subscriber lifecycle management

- `src/middleware/rateLimiter.js` - Distributed rate limiting
  - Redis ZSET-based consumption lag removal algorithm
  - Fallback to in-memory mode when Redis unavailable
  - `close()` function for clean Redis client disconnection
  - Uses `crypto` for unique hash key generation per message

### 2. **Test Infrastructure**
- `src/test/pubsub.test.js` - Pub/sub lifecycle tests
  - Test mode exports mock functions preventing `pubClient`/`subClient` undefined errors
  - `redisReady` flag checks both `redisClient.status === 'ready'` and `!useMemoryFallback`
  - Tests validate clean teardown without `--forceExit` requirement

- `src/test/rateLimiter-distributed.test.js` - Distributed rate limiting tests
  - Requires bus state reset inside `beforeAll()` for instance isolation
  - Shared `__KB_RATE_LIMITER_REDIS__` bus persists state across `jest.resetModules()` calls

### 3. **Configuration**
- Environment variables via `.env`:
  - `REDIS_URL` - Redis connection string
  - `NODE_ENV` - Environment mode (development/test/production)
  - `INSTANCE_ID` - Unique instance identifier
  - `PORT` - Server port (default: 8080)

### 4. **Data Flow**
1. Client sends message → Rate limiter check → Pub/sub publish
2. Redis broadcasts to all connected instances
3. WebSocket servers distribute to connected clients
4. Self-publishing filtered via `sourceInstance` check

### 5. **Deployment Considerations**
- Multiple instances require `--forceExit` for clean shutdown
- Rate limiter counters not isolated across instances without `jest.resetModules()` + bus reset
- Pub/sub uses instance-based filtering to prevent message loops
- Redis clustering recommended for production-scale deployments

### 6. **Known Issues & Fixes**
- **Pub/sub test mode**: Added mock exports in `NODE_ENV=test` mode (lines 3-12 of pubsub.js)
- **Rate limiter distributed test**: Need `BUS.clients = []; BUS.store = new Map();` in `beforeAll()` (rateLimiter-distributed.test.js lines 77-85)
- **Teardown cleanup**: `pubsub.close()` and `rateLimiter.close()` cleanly disconnect Redis clients
- **Test mode conditional init**: Redis clients initialized only in non-test mode (pubsub.js lines 15-21)