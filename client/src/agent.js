import WebSocket from "ws";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import {
  CLIENT_MSG,
  SERVER_MSG,
  CHUNK_SIZE,
  FILE_PATH_DEFAULT,
} from "../../shared/protocol.js";

const SERVER_URL = process.env.SERVER_URL || "ws://localhost:8080";
const CLIENT_ID = process.env.CLIENT_ID || "restaurant-01";
const RECONNECT_DELAY = 3000;

function sendFile(ws, requestId) {
  const filePath = path.join(os.homedir(), FILE_PATH_DEFAULT);

  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    ws.send(
      JSON.stringify({
        type: CLIENT_MSG.ERROR,
        requestId,
        message: `file not found: ${filePath}`,
      })
    );
    return;
  }

  console.log(`[${CLIENT_ID}] sending ${stat.size} bytes`);
  ws.send(
    JSON.stringify({
      type: CLIENT_MSG.DOWNLOAD_START,
      requestId,
      size: stat.size,
    })
  );

  const hash = crypto.createHash("sha256");
  const stream = fs.createReadStream(filePath, { highWaterMark: CHUNK_SIZE });
  let sent = 0;

  stream.on("data", (chunk) => {
    hash.update(chunk);
    ws.send(chunk);
    sent += chunk.length;

    // Backpressure: pause reading if the socket is congested.
    if (ws.bufferedAmount > CHUNK_SIZE * 16) {
      stream.pause();
      const resume = () => {
        if (ws.bufferedAmount <= CHUNK_SIZE * 4) stream.resume();
        else setTimeout(resume, 20);
      };
      resume();
    }
  });

  stream.on("end", () => {
    ws.send(
      JSON.stringify({
        type: CLIENT_MSG.DOWNLOAD_END,
        requestId,
        size: sent,
        sha256: hash.digest("hex"),
      })
    );
    console.log(`[${CLIENT_ID}] sent ${sent} bytes`);
  });

  stream.on("error", (err) => {
    ws.send(
      JSON.stringify({
        type: CLIENT_MSG.ERROR,
        requestId,
        message: err.message,
      })
    );
  });
}

function connect() {
  console.log(`[${CLIENT_ID}] connecting to ${SERVER_URL}...`);
  const ws = new WebSocket(SERVER_URL);

  ws.on("open", () => {
    console.log(`[${CLIENT_ID}] connected`);
    ws.send(JSON.stringify({ type: CLIENT_MSG.REGISTER, clientId: CLIENT_ID }));
  });

  ws.on("message", (data) => {
    const msg = JSON.parse(data.toString());

    if (msg.type === SERVER_MSG.REGISTERED) {
      console.log(`[${CLIENT_ID}] registered with server`);
    }

    if (msg.type === SERVER_MSG.DOWNLOAD_REQUEST) {
      sendFile(ws, msg.requestId);
    }
  });

  ws.on("close", () => {
    console.log(`[${CLIENT_ID}] disconnected, retrying in ${RECONNECT_DELAY}ms`);
    setTimeout(connect, RECONNECT_DELAY);
  });

  ws.on("error", (err) => {
    console.error(`[${CLIENT_ID}] error: ${err.message}`);
  });
}

connect();