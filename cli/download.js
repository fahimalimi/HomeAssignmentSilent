#!/usr/bin/env node
import process from "process";

const SERVER_URL = process.env.SERVER_URL || "http://localhost:8080";
const clientId = process.argv[2];

if (!clientId) {
  console.error("Usage: npm run download -- <clientId>");
  console.error("       node cli/download.js restaurant-01");
  process.exit(1);
}

const start = Date.now();
console.log(`Requesting file from "${clientId}"...`);

try {
  const res = await fetch(`${SERVER_URL}/api/clients/${clientId}/download`, {
    method: "POST",
  });

  const body = await res.json();

  if (!res.ok) {
    console.error(`Failed: ${body.error}`);
    process.exit(1);
  }

  const secs = (Date.now() - start) / 1000;
  const mb = body.bytes / 1024 / 1024;

  console.log(`\nStatus:   ${body.status}`);
  console.log(`Client:   ${body.clientId}`);
  console.log(`Size:     ${mb.toFixed(1)} MB (${body.bytes} bytes)`);
  console.log(`SHA-256:  ${body.sha256}`);
  console.log(`Saved to: ${body.savedTo}`);
  console.log(`Time:     ${secs.toFixed(1)}s (${(mb / secs).toFixed(1)} MB/s)`);
} catch (err) {
  console.error(`Error: ${err.message}`);
  console.error(`Is the server running at ${SERVER_URL}?`);
  process.exit(1);
}