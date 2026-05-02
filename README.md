# Distributed WebSocket with Redis Pub/Sub

A minimal, fully containerized study project demonstrating a distributed WebSocket architecture with Redis pub/sub, nginx load balancing, health checks, and automatic failover.

## Architecture

```
client(s) → nginx:8082 ──▶ server-node1:8080 ──┐
  (round-robin)             Redis pub/sub      ├─ redis:6379
                            server-node2:8080 ──┘
```

- **nginx** — WebSocket-aware reverse proxy with passive health checks
- **server-node1 / server-node2** — Identical WebSocket servers that publish periodic heartbeats to Redis and broadcast them to local clients
- **redis** — Pub/sub backbone broadcasting heartbeats across all nodes
- **client-1 / client-2 / client-3** — Pure subscriber clients that connect via nginx and receive heartbeats

## Prerequisites

- Docker + Docker Compose
- Node.js 22+ (only if running client/server outside Docker)

## Quick Start

```bash
# Start everything (redis, both nodes, nginx, 3 clients)
npm run infra:up

# Watch all logs
npm run infra:logs

# Shutdown everything
npm run infra:down
```

The server nodes will automatically publish heartbeats every 15 seconds. All connected clients receive them via Redis pub/sub.

## Available Scripts

| Script | Description |
|--------|-------------|
| `npm run deps:check` | Check for outdated dependencies |
| `npm run type:check` | Run TypeScript type checking |
| `npm run infra:up` | Build and start the full Docker stack |
| `npm run infra:down` | Stop and remove all containers |
| `npm run infra:logs` | Tail logs from all services |
| `npm run dev:server` | Run a single server node on the host (port 8080) |
| `npm run dev:client` | Run the client on the host (connects to localhost:8082) |

## File Structure

```
.
├── src/
│   ├── server.ts       # WebSocket server with /health endpoint, Redis pub/sub, heartbeats
│   └── client.ts       # Auto-reconnecting WebSocket subscriber client
├── nginx/
│   └── nginx.conf      # Load balancer config with passive health checks
├── docker-compose.yml  # Full containerized stack with 3 clients
├── Dockerfile          # Node.js base image for server and client
├── package.json
├── tsconfig.json
└── README.md           # This file
```

## How It Works

### Heartbeat Flow

1. Each server node starts a `setInterval` that fires every **15 seconds**
2. The node publishes a heartbeat to Redis channel `broadcast`:
   ```
   heartbeat from node1 at 2026-05-02T12:00:00.000Z
   ```
3. **All** nodes subscribed to `broadcast` receive the heartbeat
4. Each node forwards the heartbeat to its locally connected WebSocket clients
5. Every client receives: `[from redis] heartbeat from node1 at 2026-05-02T12:00:00.000Z`

Because both nodes publish independently, clients see heartbeats from **both** nodes, proving the distributed pub/sub works.

### Failover Behavior

- If a node crashes, nginx detects failed connections and removes it from rotation
- The client WebSocket disconnects and auto-reconnects after 1 second
- The reconnection routes to the surviving node via nginx
- Heartbeats continue to flow from the surviving node through Redis
- When the dead node restarts, it rejoins the pool after passing health checks

## Test Plan

### Test 1 — Health Endpoint

Verify each node exposes a working `/health` endpoint.

```bash
# Start the stack
npm run infra:up

# Wait 10 seconds, then query health
curl http://localhost:8082/health
```

**Expected:**
```json
{"status":"ok","node":"node1"}
# or
{"status":"ok","node":"node2"}
```

**Verify Docker health status:**
```bash
docker compose ps
```
Both `server-node1` and `server-node2` should show `(healthy)`.

---

### Test 2 — Single Client Receiving Heartbeats

Verify one client connects and receives periodic heartbeats.

```bash
npm run infra:up
npm run infra:logs
```

**Expected log output (every 15 seconds):**
```
server-node1-1  | Publishing: heartbeat from node1 at 2026-05-02T12:00:00.000Z
server-node2-1  | Publishing: heartbeat from node2 at 2026-05-02T12:00:00.000Z
client-1-1      | Received: [from redis] heartbeat from node1 at 2026-05-02T12:00:00.000Z
client-1-1      | Received: [from redis] heartbeat from node2 at 2026-05-02T12:00:00.000Z
```

---

### Test 3 — Multiple Clients on Different Nodes (Cross-Node Broadcasting)

**Goal:** Prove clients on `node1` receive heartbeats published by `node2` via Redis.

The stack already starts 3 clients (`client-1`, `client-2`, `client-3`). Due to nginx round-robin, they land on different nodes.

```bash
# Terminal 1: Start the stack
npm run infra:up

# Terminal 2: Watch logs
npm run infra:logs
```

**Expected behavior:**
- All 3 clients connect (some land on `node1`, others on `node2`)
- Every heartbeat from **either** node is received by **all** clients
- Logs show both `server-node1` and `server-node2` publishing, and all clients receiving

---

### Test 4 — Node Failure and Client Failover

```bash
# Ensure stack is running
npm run infra:up

# Terminal 1: Watch logs
npm run infra:logs

# Terminal 2: Kill node1
docker compose stop server-node1
```

**Expected:**
```
client-1-1      | Disconnected. Reconnecting...
client-1-1      | Connected
server-node2-1  | Client connected to node2
server-node2-1  | Publishing: heartbeat from node2 at 2026-05-02T12:00:15.000Z
client-1-1      | Received: [from redis] heartbeat from node2 at 2026-05-02T12:00:15.000Z
```

Clients that were on `node1` reconnect to `node2` and continue receiving heartbeats.

**Verify:**
```bash
docker compose ps
```
`server-node1` should be absent or show `Exit`.

---

### Test 5 — Node Recovery

After Test 4, restart the dead node:

```bash
docker compose start server-node1

# Wait 10 seconds for health checks
docker compose ps
```

**Expected:** `server-node1` shows `Up X seconds (healthy)`.

Restart a client to force a new connection:
```bash
docker compose restart client-1
```

The new connection may land on `node1` or `node2` (round-robin). Heartbeats from both nodes should resume being received by all clients.

---

### Test 6 — Redis Failure Resilience

```bash
# Ensure stack is running
npm run infra:up

# Kill Redis
docker compose stop redis
```

**Expected:**
- Existing WebSocket connections between clients and nodes **remain alive**
- New heartbeats **fail to publish** to Redis (no broadcast)
- Node logs show Redis reconnection attempts
- Clients stop receiving heartbeats until Redis returns

**Recovery:**
```bash
docker compose start redis
```

Nodes auto-reconnect to Redis. Heartbeat publishing resumes without restarting any services.

---

## Quick Smoke Test (One-Liner)

```bash
# 1. Start everything
npm run infra:up

# 2. Check health
curl -s http://localhost:8082/health

# 3. Watch logs for 30 seconds
npm run infra:logs

# 4. Kill a node and watch failover
docker compose stop server-node1

# 5. Bring it back
docker compose start server-node1

# 6. Clean up
npm run infra:down
```

## Troubleshooting

| Issue | Cause | Fix |
|-------|-------|-----|
| `Connection error` in client logs | nginx not ready yet | Wait 5 seconds after `infra:up` |
| Port `8082` already in use | Another process using the port | `lsof -i :8082` and kill it, or change the host port in `docker-compose.yml` |
| Node shows `(unhealthy)` | Server crashed or `/health` not responding | Check logs with `docker compose logs server-node1` |
| No heartbeats received | Redis not running | `docker compose ps` and verify `redis` is up |
| `npm run type:check` fails | Missing types | `npm install` |

## Tech Stack

- **TypeScript** — Type-safe Node.js
- **ws** — WebSocket library
- **ioredis** — Redis client with pub/sub support
- **nginx** — Reverse proxy and load balancer
- **Docker + Docker Compose** — Full containerization

## License

ISC
