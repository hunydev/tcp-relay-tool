# TCP Relay + Web UI

A self-hosted tool for testing raw TCP communication from your browser. The browser can't make raw TCP connections, so this tool provides a server that handles TCP connections while you control everything through a web interface.

Think of it as "Postman for TCP" or "RequestBin for raw sockets".

## Features

- **TCP Client Mode**: Connect to any TCP endpoint, send/receive data
- **TCP Server Mode**: Listen on a port, accept connections, send/receive data
- **Real-time Updates**: WebSocket-based communication for instant feedback
- **Encoding Options**: Text (UTF-8) or Hex display/input
- **Framing Options**: Raw or newline-delimited messages
- **Line Ending Options**: Automatically append LF (`\n`) or CRLF (`\r\n`) when sending
- **Session Management**: Create, disconnect, reconnect, and delete sessions
- **Logging**: All messages are logged with timestamps and stored in SQLite
- **Authentication**: Optional Bearer token protection
- **SSRF Protection**: Optional allowlist for restricting outbound connections

## Quick Start

### Using Docker Compose (Recommended)

```bash
# Clone and start
git clone <repo-url> tcp-relay-tool
cd tcp-relay-tool
docker compose up -d

# Open in browser
open http://localhost:3000
```

### Local Development

```bash
# Terminal 1: Start server
cd server
npm install
npm run dev

# Terminal 2: Start web UI
cd web
npm install
npm run dev

# Open http://localhost:3000
```

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `8080` | Server port |
| `AUTH_TOKEN` | (empty) | Bearer token for authentication. Empty = no auth |
| `SSRF_ALLOWLIST` | (empty) | Comma-separated list of allowed hosts/CIDRs |
| `MAX_PAYLOAD_SIZE` | `1048576` | Max payload size in bytes (default 1MB) |
| `IDLE_TIMEOUT` | `300000` | Connection idle timeout in ms (default 5min) |
| `ENABLE_ECHO_SERVER` | `true` | Start built-in echo server on port 9000 |
| `DATA_DIR` | `./data` | Directory for SQLite database |

### Example: Production with Auth

```bash
# .env file
AUTH_TOKEN=your-secret-token-here
SSRF_ALLOWLIST=127.0.0.1,10.0.0.0/8,*.internal.example.com

# Start
docker compose up -d
```

## Usage

### TCP Client Mode

1. Click "+ 🔌" to create a new client connection
2. Enter the target host and port (e.g., `127.0.0.1:9000` for the built-in echo server)
3. Select framing (raw or newline) and encoding (text or hex)
4. Click "Connect"
5. Type in the send panel and click "Send" or press Ctrl+Enter
6. Optionally select a line ending (None, LF, or CRLF) to auto-append
7. View responses in the log viewer
8. Use the "×" button on session items to delete them

### TCP Server Mode

1. Click "+ 📡" to create a new server listener
2. Enter the port to listen on
3. Click "Start Listening"
4. External clients can now connect to that port
5. Click on individual connections in the sidebar to send responses

### Testing with Echo Server

The built-in echo server runs on port 9000 and echoes back everything you send:

```bash
# Test with nc
echo "Hello" | nc localhost 9000

# Or use the web UI to connect to 127.0.0.1:9000
```

### Testing TCP Server Mode

```bash
# Start a listener on port 9001 via the web UI, then:
nc localhost 9001
# Type messages - they'll appear in the web UI
# Send responses from the web UI - they'll appear in nc
```

## API Reference

### WebSocket Events

| Event | Direction | Description |
|-------|-----------|-------------|
| `auth` | Client → Server | Authenticate with token |
| `auth.result` | Server → Client | Authentication result |
| `session.create` | Client → Server | Create client TCP session |
| `session.close` | Client → Server | Close session |
| `session.list` | Client ↔ Server | List all sessions |
| `session.status` | Server → Client | Session status update |
| `tcp.send` | Client → Server | Send data over TCP |
| `tcp.recv` | Server → Client | Received data from TCP |
| `server.listen` | Client → Server | Start TCP server listener |
| `server.stop` | Client → Server | Stop TCP server |
| `server.conn.open` | Server → Client | New connection accepted |
| `server.conn.close` | Client ↔ Server | Connection closed |
| `logs.query` | Client → Server | Query log entries |
| `logs.result` | Server → Client | Log query results |

### REST API

```
GET /api/sessions          # List all sessions
GET /api/sessions/:id/logs # Get logs for a session
GET /api/logs              # Query all logs
GET /api/config            # Get server configuration
GET /health                # Health check
```

## ⚠️ Security Warning

**This tool can connect to any TCP endpoint, including internal networks!**

- **NEVER** expose this tool to the public internet without authentication
- Use `AUTH_TOKEN` to require authentication
- Use `SSRF_ALLOWLIST` to restrict which hosts can be connected to
- Consider running in an isolated network

### SSRF Protection

The `SSRF_ALLOWLIST` environment variable accepts:
- IP addresses: `127.0.0.1`
- CIDR ranges: `10.0.0.0/8`, `192.168.0.0/16`
- Wildcard hostnames: `*.example.com`

Example:
```bash
SSRF_ALLOWLIST=127.0.0.1,10.0.0.0/8,*.internal.company.com
```

When empty (default), all hosts are allowed. Use this only in trusted environments.

## Architecture

```
┌──────────────┐     WebSocket      ┌──────────────┐      TCP       ┌──────────────┐
│    Browser   │ ─────────────▶ │    Server    │ ───────────▶ │ TCP Endpoint │
│   (React)    │ ◀───────────── │   (Node.js)  │ ◀─────────── │              │
└──────────────┘                  └──────────────┘                  └──────────────┘
                                        │
                                        ▼
                                ┌──────────────┐
                                │    SQLite    │
                                │   (Logs)     │
                                └──────────────┘
```

## Tech Stack

- **Server**: Node.js + TypeScript + Express + ws + better-sqlite3
- **Web UI**: React + Vite + TypeScript + Zustand
- **Database**: SQLite
- **Deployment**: Docker Compose

## License

MIT
