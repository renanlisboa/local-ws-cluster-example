# Distributed WebSocket with Redis Pub/Sub

A minimal, fully containerized study project demonstrating a distributed WebSocket architecture with Redis pub/sub, nginx load balancing, health checks, and automatic failover.

## Architecture

```
client(s) → nginx:8082 ──▶ server-node1:8080 ──┐
  (round-robin)             Redis pub/sub      ├─ redis:6379
                            server-node2:8080 ──┘
```

- **nginx** — WebSocket-aware reverse proxy with passive health checks
- **server-node1 / server-node2** — Identical WebSocket servers sharing a single Redis pub/sub channel
- **redis** — Pub/sub backbone broadcasting messages across all nodes
- **client** — Auto-reconnecting WebSocket client connecting via nginx

## Prerequisites

- Docker + Docker Compose
- Node.js 22+ (only if running client/server outside Docker)

## Quick Start

```bash
# Start everything (redis, both nodes, nginx, client)
npm run infra:up

# Watch all logs
npm run infra:logs

# Shutdown everything
npm run infra:down
```

The client container will automatically connect and start sending messages.

## Available Scripts

| Script | Description |
|--------|-------------|
| `npm run infra:up` | Build and start the full Docker stack |
| `npm run infra:down` | Stop and remove all containers |
| `npm run infra:logs` | Tail logs from all services |
| `npm run type:check` | Run TypeScript type checking |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run dev:server` | Run a single server node on the host (port 8080) |
| `npm run dev:client` | Run the client on the host (connects to localhost:8082) |

## File Structure

```
.
├── src/
│   ├── server.ts       # WebSocket server with /health endpoint, Redis pub/sub
│   └── client.ts       # Auto-reconnecting WebSocket client
├── nginx/
│   └── nginx.conf      # Load balancer config with passive health checks
├── docker-compose.yml  # Full containerized stack
├── Dockerfile          # Node.js base image for server and client
├── package.json
├── tsconfig.json
└── README.md           # This file
```

## How It Works

### Message Flow

1. Client connects to `ws://localhost:8082` (nginx)
2. Nginx round-robins the connection to either `server-node1` or `server-node2`
3. Client sends a message (e.g., `"hello"`)
4. The receiving node publishes the message to Redis channel `broadcast`
5. **All** nodes subscribed to `broadcast` receive the message
6. Each node forwards the message to its locally connected clients
7. Every client receives: `[from redis] hello`

### Failover Behavior

- If a node crashes, nginx detects failed connections and removes it from rotation
- The client WebSocket disconnects and auto-reconnects after 1 second
- The reconnection routes to the surviving node via nginx
- Messages continue to flow through Redis and the surviving node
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

### Test 2 — Single Client Connectivity

Verify one client can connect, send, and receive messages.

```bash
npm run infra:up
npm run infra:logs
```

**Expected log output:**
```
client-1        | Connected
server-node1-1  | Client connected to node1
client-1        | Received: [from redis] hello
server-node1-1  | Node node1 received: hello
```

---

### Test 3 — Multiple Clients on Different Nodes (Cross-Node Messaging)

**Goal:** Prove a client on `node1` receives messages sent by a client on `node2` via Redis.

Run additional clients from the host:

```bash
# Terminal 1: Start the stack
npm run infra:up

# Terminal 2: Watch logs
npm run infra:logs

# Terminal 3: Run a second client from the host
npx tsx src/client.ts

# Terminal 4 (optional): Run a third client
npx tsx src/client.ts
```

**Expected behavior:**
- Multiple clients connect (some may land on `node1`, others on `node2`)
- Every message from any client is received by **all** clients
- Logs show both `server-node1` and `server-node2` receiving and forwarding messages

---

### Test 4 — Node Failure and Client Failover

```bash
# Ensure stack is running with at least one client
npm run infra:up

# Terminal 1: Watch logs
npm run infra:logs

# Terminal 2: Kill node1
docker compose stop server-node1
```

**Expected:**
```
client-1        | Disconnected. Reconnecting...
client-1        | Connected
server-node2-1  | Client connected to node2
server-node2-1  | Node node2 received: hello
client-1        | Received: [from redis] hello
```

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

Restart the client to force a new connection:
```bash
docker compose restart client
```

The new connection may land on `node1` or `node2` (round-robin).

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
- New messages **fail to publish** to Redis (no broadcast)
- Node logs show Redis reconnection attempts

**Recovery:**
```bash
docker compose start redis
```

Nodes auto-reconnect to Redis. Pub/sub resumes without restarting any services.

---

## Quick Smoke Test (One-Liner)

```bash
# 1. Start everything
npm run infra:up

# 2. Check health
curl -s http://localhost:8082/health

# 3. Watch logs
npm run infra:logs

# 4. In another terminal, run a second client
npx tsx src/client.ts

# 5. Kill a node and watch failover
docker compose stop server-node1

# 6. Bring it back
docker compose start server-node1

# 7. Clean up
npm run infra:down
```

## Troubleshooting

| Issue | Cause | Fix |
|-------|-------|-----|
| `Connection error` in client logs | nginx not ready yet | Wait 5 seconds after `infra:up` |
| Port `8082` already in use | Another process using the port | `lsof -i :8082` and kill it, or change the host port in `docker-compose.yml` |
| Node shows `(unhealthy)` | Server crashed or `/health` not responding | Check logs with `docker compose logs server-node1` |
| Messages not broadcast | Redis not running | `docker compose ps` and verify `redis` is up |
| `npm run type:check` fails | Missing types | `npm install` |

## Tech Stack

- **TypeScript** — Type-safe Node.js
- **ws** — WebSocket library
- **ioredis** — Redis client with pub/sub support
- **nginx** — Reverse proxy and load balancer
- **Docker + Docker Compose** — Full containerization

## License

ISC
