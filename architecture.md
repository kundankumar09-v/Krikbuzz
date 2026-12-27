# Krikbuzz Live Architecture

## Overview
Krikbuzz Live is a MERN application for live cricket coverage. The persistent
`demo` match is started automatically and marked as simulator data. Optional
provider-backed fixtures are kept separate. MongoDB stores matches, balls,
predictions, and chat; WebSocket provides realtime delivery; Redis Pub/Sub
relays events across backend instances.

## Architecture Components

### Backend services
- `backend/server.js` initializes the HTTP and WebSocket servers, connects to MongoDB, starts the demo simulator, and then begins listening.
- `backend/src/services/ballService.js` persists sequenced deliveries and starts non-blocking, data-only commentary.
- `backend/src/services/wsService.js` replays persisted balls and fans out ordered events to local WebSocket clients.
- `backend/src/services/pubsub.js` relays realtime events between instances and filters messages from the originating instance.
- `backend/src/middleware/rateLimiter.js` uses Redis for a distributed chat limit and an in-memory fallback.
- `backend/src/services/aiService.js` computes match answers and three-point innings summaries from recorded data; chat moderation falls back to explicit abuse checks without blocking ordinary conversation.

### Frontend
- `frontend/src/services/ws.js` opens an authenticated `/ws` connection for the selected match, resumes from the last ball sequence, and reconnects with backoff.
- `frontend/src/components/ChatBox.jsx` loads the selected match's chat history and only appends chat events for that match.

### Test coverage
- `backend/src/test/pubsub.test.js` covers Redis lifecycle and origin filtering.
- `backend/src/test/rateLimiter-distributed.test.js` covers the Redis-backed and in-memory 5-per-10-second policy.
- `backend/src/test/ws-ordering.test.js` covers replay/live ordering, missing-sequence recovery, and duplicate suppression.
- `backend/src/test/simulator.test.js` verifies demo creation, persistence, and ongoing delivery generation.
- `frontend/e2e/` contains parallel-safe Playwright flows with mocked API responses and an offline scorecard test.

### Configuration
Runtime configuration is read from `.env`; Redis is optional for one backend
instance, while MongoDB and a valid JWT secret are required.

### Data flow
1. A delivery is assigned a monotonically increasing match sequence and saved to MongoDB.
2. The originating instance sends it to its local sockets and publishes it to Redis when available.
3. Other instances deliver the event to their local sockets; origin filtering prevents loops.
4. Reconnecting clients provide `since=<seq>`; persisted missed balls are sent in sequence before buffered live events.

### Deployment considerations
- Use a shared MongoDB and Redis for multi-instance deployments.
- Configure a unique `INSTANCE_ID` per process.
- The current fan-out model keeps sockets in process memory; use a load balancer that supports long-lived WebSocket connections.
- Redis Pub/Sub is transient; persisted ball replay repairs missed ball events, but chat is not a durable queue.
- Do not claim capacity for 100,000 fans without load tests. Dedicated WebSocket gateways, backpressure, partitioned channels or durable streams, and event-loop/slow-client monitoring are likely required at that scale.

### Test commands
- Backend tests: `cd backend && npm test -- --runInBand`
- Frontend E2E tests: `cd frontend && npm test`
- Frontend production build: `cd frontend && npm run build`

Playwright runs both Mobile Chrome and Desktop Chrome.

## Architecture Diagrams

### 1. System overview

```mermaid
flowchart TB
    subgraph Browser["Fan browser"]
        UI["React UI"]
        WS["Authenticated WebSocket client"]
    end

    LB["Load balancer"]

    subgraph App["Backend instances"]
        A["Instance A<br/>Node.js + Express"]
        B["Instance B<br/>Node.js + Express"]
        C["Instance C<br/>Node.js + Express"]
    end

    subgraph Redis["Redis"]
        PUBSUB["Pub/Sub channels"]
        LIMIT["Chat rate-limit sorted sets"]
    end

    DB[("MongoDB")]

    UI -->|HTTPS API| LB
    WS -->|WSS /ws| LB
    LB --> A
    LB --> B
    LB --> C

    A <-->|publish and subscribe| PUBSUB
    B <-->|publish and subscribe| PUBSUB
    C <-->|publish and subscribe| PUBSUB

    A -->|atomic rate-limit script| LIMIT
    B -->|atomic rate-limit script| LIMIT
    C -->|atomic rate-limit script| LIMIT

    A -->|persist match data| DB
    B -->|persist match data| DB
    C -->|persist match data| DB
```

### 2. WebSocket delivery and replay

```mermaid
flowchart LR
    Client["Client"] -->|WSS /ws: matchId, since, and token| InstanceA["Backend instance A"]
    InstanceA -->|register socket and buffer live balls| Queue["Per-socket sequence queue"]
    InstanceA -->|query seq greater than since| Mongo[("MongoDB")]
    Mongo -->|persisted balls in sequence order| Queue
    Queue -->|deduplicate and deliver in increasing sequence| Client

    InstanceA -->|persist delivery| Mongo
    InstanceA -->|publish event with sourceInstance| Redis["Redis Pub/Sub"]
    Redis --> InstanceB["Backend instance B"]
    InstanceB --> OriginCheck{"sourceInstance is this instance?"}
    OriginCheck -->|Yes| Drop["Drop own published event"]
    OriginCheck -->|No| LocalSockets["Deliver to matching local sockets"]
```

Each backend instance serves its own connected sockets. A ball is persisted and
sent locally before being published to Redis; remote instances deliver it to
their matching sockets. Reconnecting clients replay stored balls and merge
events received during replay into the same ordered queue.

### 3. Redis connection and Pub/Sub lifecycle

```mermaid
flowchart TD
    Start["Backend starts"] --> Config["Use REDIS_URL or redis://localhost:6379"]
    Config --> Clients["Create publisher and subscriber clients"]
    Clients --> Ready{"Both clients ready?"}
    Ready -->|No| Local["Keep local realtime delivery; log Redis unavailable"]
    Ready -->|Yes| Subscribe["Subscribe to requested channels"]
    Subscribe --> Publish["Publish event with sourceInstance"]
    Publish --> Redis["Redis Pub/Sub"]
    Redis --> Receive["Subscriber receives event"]
    Receive --> OwnOrigin{"sourceInstance matches this instance?"}
    OwnOrigin -->|Yes| Drop["Drop own event"]
    OwnOrigin -->|No| Handler["Forward event to channel handlers"]
    Reconnect["Subscriber reconnects"] --> Subscribe
```

### 4. Distributed chat rate limiting

```mermaid
flowchart TD
    Request["Chat request"] --> Available{"Redis rate limiter ready?"}
    Available -->|Yes| Prune["Remove sorted-set entries older than 10 seconds"]
    Prune --> Count["Count remaining entries"]
    Count --> AtLimit{"Count is at least 5?"}
    AtLimit -->|Yes| Reject["Reject with HTTP 429"]
    AtLimit -->|No| Add["Add unique timestamp and set key expiry"]
    Add --> Allow["Allow request"]

    Available -->|No or Redis error| Memory["Read in-memory timestamps for this user"]
    Memory --> MemoryLimit{"Already 5 in the last 10 seconds?"}
    MemoryLimit -->|Yes| Reject
    MemoryLimit -->|No| Record["Record timestamp in memory"]
    Record --> Allow
```

### 5. Test isolation

```mermaid
flowchart LR
    Jest["Backend Jest tests"] --> Mongo["MongoDB Memory Server for integration tests"]
    Jest --> Doubles["Redis and WebSocket test doubles where needed"]
    Playwright["Frontend Playwright tests"] --> Vite["Vite development server"]
    Playwright --> Routes["Per-test API route mocks"]
    Playwright --> Browsers["Mobile and Desktop Chrome"]
```