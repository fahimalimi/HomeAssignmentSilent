import express from "express";
import { WebSocketServer } from "ws";
import { createServer } from "http";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { CLIENT_MSG, SERVER_MSG } from "../../shared/protocol.js";

const PORT = process.env.PORT || 8080;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOWNLOAD_DIR = path.join(__dirname, "../../downloads");

fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

const app = express();
app.use(express.json());

const httpServer = createServer(app);
const wss = new WebSocketServer({ server: httpServer });

const clients = new Map();   // clientId -> ws
const transfers = new Map(); // requestId -> transfer state

wss.on("connection", (ws) => {
  let clientId = null;

  ws.on("message", (data, isBinary) => {
    // Binary frame = a file chunk for this socket's active transfer.
    if (isBinary) {
      const transfer = ws._transfer;
      if (!transfer) return;

      transfer.hash.update(data);
      transfer.received += data.length;
      transfer.out.write(data);
      return;
    }

    const msg = JSON.parse(data.toString());

    if (msg.type === CLIENT_MSG.REGISTER) {
      clientId = msg.clientId;
      clients.set(clientId, ws);
      console.log(`[server] registered: ${clientId} (${clients.size} online)`);
      ws.send(JSON.stringify({ type: SERVER_MSG.REGISTERED, clientId }));
      return;
    }

    if (msg.type === CLIENT_MSG.DOWNLOAD_START) {
      const dest = path.join(DOWNLOAD_DIR, `${clientId}-${Date.now()}.txt`);
      const transfer = {
        requestId: msg.requestId,
        clientId,
        expectedSize: msg.size,
        received: 0,
        dest,
        hash: crypto.createHash("sha256"),
        out: fs.createWriteStream(dest),
        startedAt: Date.now(),
      };
      ws._transfer = transfer;
      transfers.set(msg.requestId, transfer);
      console.log(`[server] transfer started: ${clientId} -> ${dest} (${msg.size} bytes)`);
      return;
    }

    if (msg.type === CLIENT_MSG.DOWNLOAD_END) {
      const transfer = ws._transfer;
      if (!transfer) return;

      transfer.out.end(() => {
        const localHash = transfer.hash.digest("hex");
        const ok = localHash === msg.sha256 && transfer.received === msg.size;
        const secs = (Date.now() - transfer.startedAt) / 1000;

        transfer.status = ok ? "complete" : "failed";
        transfer.sha256 = localHash;
        transfer.expectedHash = msg.sha256;

        console.log(
          `[server] transfer ${transfer.status}: ${transfer.received} bytes in ${secs.toFixed(1)}s ` +
          `(${(transfer.received / 1024 / 1024 / secs).toFixed(1)} MB/s) hash=${ok ? "OK" : "MISMATCH"}`
        );

        if (transfer.resolve) transfer.resolve({ ok, transfer });
      });

      ws._transfer = null;
      return;
    }

    if (msg.type === CLIENT_MSG.ERROR) {
      console.error(`[server] client error: ${msg.message}`);
      const transfer = transfers.get(msg.requestId);
      if (transfer?.reject) transfer.reject(new Error(msg.message));
      return;
    }
  });

  ws.on("close", () => {
    if (clientId) {
      clients.delete(clientId);
      console.log(`[server] disconnected: ${clientId} (${clients.size} online)`);
    }
  });
});

app.get("/api/clients", (req, res) => {
  res.json({ clients: [...clients.keys()] });
});

app.post("/api/clients/:id/download", async (req, res) => {
  const ws = clients.get(req.params.id);
  if (!ws) {
    return res.status(404).json({ error: `client not connected: ${req.params.id}` });
  }

  const requestId = crypto.randomUUID();

  try {
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("transfer timed out")), 5 * 60 * 1000);

      const check = setInterval(() => {
        const t = transfers.get(requestId);
        if (t?.resolve) return;
        if (t) {
          t.resolve = (v) => { clearTimeout(timer); clearInterval(check); resolve(v); };
          t.reject = (e) => { clearTimeout(timer); clearInterval(check); reject(e); };
        }
      }, 50);

      ws.send(JSON.stringify({ type: SERVER_MSG.DOWNLOAD_REQUEST, requestId }));
    });

    res.json({
      status: result.ok ? "complete" : "hash_mismatch",
      clientId: req.params.id,
      requestId,
      bytes: result.transfer.received,
      sha256: result.transfer.sha256,
      savedTo: result.transfer.dest,
    });
  } catch (err) {
    res.status(500).json({ error: err.message, requestId });
  }
});

httpServer.listen(PORT, () => {
  console.log(`[server] listening on http://localhost:${PORT}`);
  console.log(`[server] downloads -> ${DOWNLOAD_DIR}`);
});