import { WebSocketServer, WebSocket, type RawData } from "ws";
import Redis from "ioredis";

const NODE_ID = process.env.NODE_ID ?? "unknown";
const PORT = Number(process.env.PORT ?? "8080");

const wss = new WebSocketServer({ port: PORT });
const pub = new Redis();
const sub = new Redis();

sub.subscribe("broadcast");

sub.on("message", (_, message) => {
  wss.clients.forEach((client: WebSocket) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(`[from redis] ${message}`);
    }
  });
});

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
