import fs from "fs";
import os from "os";
import path from "path";

const TARGET = 100 * 1024 * 1024; // 100 MB
const CHUNK = "Silentmode Home Assignment".repeat(1000);
const out = path.join(os.homedir(), "file_to_download.txt");

const stream = fs.createWriteStream(out);
let written = 0;

function write() {
  while (written < TARGET) {
    const remaining = TARGET - written;
    const data = remaining < CHUNK.length ? CHUNK.slice(0, remaining) : CHUNK;
    written += Buffer.byteLength(data);
    if (!stream.write(data)) return stream.once("drain", write);
  }
  stream.end(() => console.log(`Wrote ${written} bytes to ${out}`));
}

write();