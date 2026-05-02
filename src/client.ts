import { WebSocket, type RawData } from "ws";

const WS_URL = process.env.WS_URL ?? "ws://localhost:8082";

let ws: WebSocket;

function connect() {
  ws = new WebSocket(WS_URL);

  ws.on("open", () => {
    console.log("Connected");
    ws.send("hello");
  });

  ws.on("message", (msg: RawData) => {
    console.log("Received:", msg.toString());
  });

  ws.on("close", () => {
    console.log("Disconnected. Reconnecting...");
    setTimeout(connect, 1000);
  });

  ws.on("error", (err) => {
    console.error("Connection error:", err.message);
  });
}

connect();
