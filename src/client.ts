import { WebSocket, type RawData } from "ws";

let ws: WebSocket;

function connect() {
  ws = new WebSocket("ws://localhost:8082");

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
