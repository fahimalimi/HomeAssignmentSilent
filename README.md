# Server-Initiated File Download from On-Premise Clients
 
Silentmode home assignment.
 
## The problem
 
Clients sit behind a router at each restaurant. No public IP, no port forwarding. The server is in the cloud and needs to pull a 100MB file from any of them.
 
The server cannot send a request to the client. There is no address to send it to. NAT only lets through connections that start from inside the network.
 
## The approach
 
Flip the direction. The client dials out to the server and keeps the connection open. The server cannot reach in, but it can send commands back down a connection the client already opened.
 
I used WebSocket. It starts as a normal outbound HTTP request, then upgrades to a persistent socket. It passes through NAT and firewalls like any web traffic. No VPN, no port forwarding, no changes to the restaurant network.
 
Flow:
 
1. Client connects out and registers with an ID
2. Server stores clientId to socket in a Map
3. API or CLI triggers a download
4. Server finds that client's socket and sends a request
5. Client streams the file back over the same socket
6. Server writes chunks to disk and checks the hash
## Design decisions
 
- **Streamed in 64KB chunks.** Neither side ever holds 100MB in memory. `readFile` would work on my laptop and break on a server serving several clients.
- **Backpressure.** `ws.send()` never blocks, so sending as fast as you read just moves the whole file into RAM anyway. The client watches `ws.bufferedAmount` and pauses the read stream when the socket is full.
- **Binary for chunks, JSON for control.** Base64 inside JSON would add ~33% for nothing.
- **SHA-256 on both sides.** Without it, "complete" only means no error, not that the bytes are right.
- **Auto-reconnect every 3s.** Restaurant wifi drops. Otherwise one blip kills the client until someone restarts it.
- **CLI calls the API.** One code path, not two implementations to keep in sync.
## Project structure
 
    cli/download.js           CLI wrapper around the API
    client/src/agent.js       the on-premise agent
    server/src/index.js       Express API + WebSocket hub
    shared/protocol.js        message types both sides import
    scripts/generate-file.js  creates the 100MB test file
    downloads/                where received files land
 
`shared/protocol.js` keeps the two sides in sync. If the client sends `"file_chunk"` and the server checks for `"chunk"`, nothing works and there is no error explaining why.
 
## Running it
 
Needs Node 18+.
 
```bash
npm install
npm run generate:file
```
 
Then three terminals:
 
```bash
npm run start:server
npm run start:client
npm run download -- restaurant-01
```
 
### Multiple clients
 
Client ID comes from an env var, so you can run several agents at once:
 
```bash
# PowerShell
$env:CLIENT_ID="restaurant-02"; npm run start:client
 
# bash
CLIENT_ID=restaurant-02 npm run start:client
```
 
Then `npm run download -- restaurant-02`.
 
`GET /api/clients` lists who is connected.
 
## API
 
**GET /api/clients**
 
```json
{ "clients": ["restaurant-01", "restaurant-02"] }
```
 
**POST /api/clients/:id/download**
 
Pulls the file. Blocks until done. 404 if the client is not connected.
 
```json
{
  "status": "complete",
  "clientId": "restaurant-01",
  "bytes": 104857600,
  "sha256": "861d0256e77f2712b3258a3dc5a17073c6a343b96bc2ca223f73946b31ed52a1",
  "savedTo": "downloads/restaurant-01-1784169130660.txt"
}
```
 
## Results
 
100MB in 1.3-1.9s on localhost, 50-75 MB/s, hash verified. On a real deployment the restaurant's upload speed would be the limit, not this code.