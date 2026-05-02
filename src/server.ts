import http from "http";
import { WebSocketServer, WebSocket, type RawData } from "ws";
import Redis from "ioredis";

const NODE_ID = process.env.NODE_ID ?? "unknown";
const PORT = Number(process.env.PORT ?? "8080");
const REDIS_HOST = process.env.REDIS_HOST ?? "localhost";
const REDIS_PORT = Number(process.env.REDIS_PORT ?? "6379");

const pub = new Redis({ host: REDIS_HOST, port: REDIS_PORT });
const sub = new Redis({ host: REDIS_HOST, port: REDIS_PORT });

sub.subscribe("broadcast");

sub.on("message", (_, message) => {
  wss.clients.forEach((client: WebSocket) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(`[from redis] ${message}`);
    }
  });
});

const server = http.createServer((req, res) => {
  if (req.url === "/health" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", node: NODE_ID }));
    return;
  }
  res.writeHead(404);
  res.end("Not Found");
});

const wss = new WebSocketServer({ server });

wss.on("connection", (ws: WebSocket) => {
  console.log(`Client connected to node ${NODE_ID}`);

  ws.on("message", (msg: RawData) => {
    console.log(`Node ${NODE_ID} received: ${msg}`);
    pub.publish("broadcast", msg.toString());
  });

  ws.on("close", () => {
    console.log(`Client disconnected from node ${NODE_ID}`);
  });
});

server.listen(PORT, () => {
  console.log(`Node ${NODE_ID} listening on port ${PORT}`);
});
