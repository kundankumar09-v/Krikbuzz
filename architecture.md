# Krikbuzz Live Backend Architecture

## Overview
Krikbuzz Live is a MERN stack application for live cricket match coverage with real-time updates via WebSocket and Redis pub/sub.

## Architecture Components

### 1. **Service Layer**
- `src/services/pubsub.js` - Redis-based publish/subscribe mechanism
- `src/middleware/rateLimiter.js` - Distributed rate limiting

### 2. **Test Infrastructure**
- `src/test/pubsub.test.js` - Pub/sub lifecycle tests
- `src/test/rateLimiter-distributed.test.js` - Distributed rate limiting tests

### 3. **Configuration**
- Environment variables via `.env`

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
- **Pub/sub test mode**: Added mock exports in `NODE_ENV=test` mode
- **Rate limiter distributed test**: Need `BUS.clients = []; BUS.store = new Map();` in `beforeAll()`
- **Teardown cleanup**: `pubsub.close()` and `rateLimiter.close()` cleanly disconnect Redis clients
- **Test mode conditional init**: Redis clients initialized only in non-test mode

## Architecture Diagrams

### 1. System Overview Diagram

```mermaid
flowchart TB
    subgraph "Client Browser"
        WS[WebSocket Client]
        UI[React UI]
    end

    subgraph "Load Balancer"
        LB[NGINX/HAProxy]
    end

    subgraph "Application Instances"
        dir1[A1[Instance A<br/>Node.js + Express]] 
        dir2[A2[Instance B<br/>Node.js + Express]]
        dir3[A3[Instance C<br/>Node.js + Express]]
    end

    subgraph "Redis"
        direction LR
        RC[Redis Cluster]
        RP[Pub/Sub]
        RL[Rate Limiter ZSET]
    end

    subgraph "Database"
        MB[(MongoDB)]
    end

    %% Connections
    WS -->|HTTP Long-polling| LB
    LB -->|Round-robin| A1
    LB -->|Round-robin| A2
    LB -->|Round-robin| A3

    A1 -->|publish| RP
    A2 -->|publish| RP
    A3 -->|publish| RP

    RP -->|broadcast| RC
    RC -->|subscribe| A1
    RC -->|subscribe| A2
    RC -->|subscribe| A3

    A1 -->|consume| RL
    A2 -->|consume| RL
    A3 -->|consume| RL

    RL -->|ZSET| RC
    RC -->|zremrangebyscore| RL

    A1 -->|MongoDB ops| MB
    A2 -->|MongoDB ops| MB
    A3 -->|MongoDB ops| MB

    style RC fill:#ff6b6b,color:#white
    style RL fill:#4ecdc4,color:#white
    style RP fill:#ffe66d,color:#black
```

### 2. Pub/Sub Lifecycle Diagram

```mermaid
flowchart TD
    subgraph "Pub/Sub Initialization"
        PUBSTART[App Start] --> CHECK{REDIS_URL?}
        CHECK -->|Yes| INIT["Initialize pubClient & subClient"]
        CHECK -->|No| MEMORY[Run in Memory Mode]
        INIT --> STATUS["Set redisReady on 'ready' event"]
        STATUS --> SUBREADY["Subscriber 'ready' event"]
        SUBREADY --> MQ["maybeFireQueuedSubscribers()"]
    end

    subgraph "Message Flow"
        dir1[Instance A] -->|publish()| PUB["pubClient.publish()"]
        dir2[Instance B] -->|publish()| PUB
        PUB -->|Redis Channel| RC
        RC -->|message| dir1
        RC -->|message| dir2
    end

    subgraph "Self-Publishing Filter"
        dir1 -->|onMessage| CHECKINST["sourceInstance === INSTANCE_ID?"]
        CHECKINST -->|Yes| DROP[Drop message]
        CHECKINST -->|No| FORWARD[Forward to handlers]
    end

    dir3[Instance C] -->|subscribe()| SUB["subClient.subscribe()"]
    SUB -->|ready| MQ
```

### 3. Distributed Rate Limiting Diagram

```mermaid
flowchart LR
    subgraph "Rate Limit Check"
        dir[Client Request] -->|userId| CHECK["consumeMessageSlot()"]
        CHECK -->|Redis Ready?| ISREDIS["isRedisReady()"]
    end

    ISREDIS -->|Yes| REDIS[Redis ZSET Algorithm]
    ISREDIS -->|No| MEM[Memory Fallback]

    subgraph "Redis ZSET Flow"
        direction TB
        KEY[rate:chat:userId] -->|ZREMRANGEBYSCORE| CLEAN[Remove expired]
        CLEAN -->|ZCARD| COUNT[Count messages]
        COUNT -->|>= MAX?| LIMIT[Rate Limited]
        LIMIT -->|ZADD| ADD[Add new timestamp]
        ADD -->|EXPIRE| TTL[Set TTL]
    end

    subgraph "Memory Fallback"
        direction TB
        USERMSG[userMessageTimestamps] -->|filter| VALID[Valid timestamps]
        VALID -->|push| SLOT[Add slot]
        SLOT -->|clean| MAP[Clean Map]
    end

    LIMIT -->|Allowed| NEXT[Proceed]
    MEM -->|Allowed| NEXT
```

### 4. Test Isolation Diagram

```mermaid
flowchart TD
    subgraph "Jest Test Isolation"
        JEST["jest.resetModules()"] --> RELOAD[Module Reload]
        RELOAD --> BUS[Shared BUS State]
        BUS -->|Problem| COUNTER[Counter Not Isolated]
        BUS -->|Fix| RESET["BUS.clients = []; BUS.store = new Map()"]
        RESET --> ISOLATED[Instance A & B Counters Isolated]
    end

    style BUS fill:#ffa726,color:#white
    style RESET fill:#6c5ce7,color:#white
```