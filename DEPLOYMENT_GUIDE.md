# Krikbuzz Deployment Guide

## Vercel Deployment ⚠️

**NOT RECOMMENDED** for full application due to Redis/MongoDB dependencies.

### Issues with Vercel Serverless:
- MongoDB connections not persistent (cold starts reset connections)
- Redis connections time out in serverless environment
- Simulator uses `setInterval` requiring persistent runtime
- WebSocket not supported in serverless

### If you must use Vercel:

1. **Frontend only** on Vercel (Vite/React works well)
2. **Backend elsewhere** (Railway/Render/Heroku/Docker)
3. Use **MongoDB Atlas** + **Upstash Redis** (serverless-compatible services)

#### Updated vercel.json (already created):
```json
{
  "version": 2,
  "builds": {
    "api": "backend/src/server.js",
    "frontend": "frontend/dist/ssr/index.js"
  },
  "routes": [
    { "src": "/api/(.*)", "dest": "/api/$1" },
    { "src": "/(.*)", "dest": "/frontend/dist/$1" }
  ],
  "functions": {
    "backend/src/server.js": { "maxDuration": 30 }
  },
  "env": {
    "NODE_ENV": "production",
    "PORT": "8080"
  }
}
```

#### Environment Variables (Vercel Dashboard):
```
NODE_ENV=production
MONGODB_URI=your_mongodb_atlas_connection_string
REDIS_URL=your_upstash_redis_url
INSTANCE_ID=unique_instance_id (auto-generate: `instance-${process.pid}-${Date.now()}`)
JWT_SECRET=32+_character_secret
CLIENT_URL=your_frontend_url
```

### Recommended Deployment Instead:

#### Option 1: Docker (Easiest - uses existing config)
```bash
docker-compose up -d
```
Uses existing `docker-compose.yml` with MongoDB + Redis services.

#### Option 2: Railway/Render/Heroku
- Traditional Node.js container/VM deployment
- Can attach Redis MongoDB add-ons
- Full application works including simulator

#### Option 3: Vercel + External Services
- Frontend: Vercel
- Backend: Railway (free tier available)
- MongoDB: MongoDB Atlas
- Redis: Upstash Redis (serverless-compatible)

### Current Project Structure:
```
backend/          - Full Express + HTTP server + simulator
frontend/         - Vite React (Vercel-compatible)
docker-compose.yml - Full stack (MongoDB + Redis + app)
vercel.json       - Just created for frontend-only deployment
DEPLOYMENT_GUIDE.md - This file
```

### Quick Local Test:
```bash
# Start full stack
docker-compose up -d

# Or locally
cd backend && npm install && npm run dev
cd frontend && npm install && npm run dev
```

---

## Summary of Changes Already Made (Session)
1. ✅ simulator.js - Redis distributed lock + processDelivery pipeline
2. ✅ wsService.js - ballProvider channel with sourceInstance filtering
3. ✅ auth.js - IP rate limiting (5 attempts/10s)
4. ✅ predictionService.js - Atomic upsert for concurrent predictions
5. ✅ playwright.config.js - Desktop Chrome test mode already configured