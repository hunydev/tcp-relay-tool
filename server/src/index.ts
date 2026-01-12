import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';
import { config } from './config.js';
import { setupWebSocket } from './websocket.js';
import { startEchoServer } from './echo-server.js';
import * as db from './db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(cors());
app.use(express.json());

// Auth middleware for REST endpoints
const authMiddleware = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (!config.authToken) {
    return next();
  }
  
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ error: 'Authorization required' });
  }
  
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (token !== config.authToken) {
    return res.status(403).json({ error: 'Invalid token' });
  }
  
  next();
};

// REST API endpoints
app.get('/api/sessions', authMiddleware, (req, res) => {
  const sessions = db.getAllSessions();
  res.json({ sessions });
});

app.get('/api/sessions/:id/logs', authMiddleware, (req, res) => {
  const id = req.params.id as string;
  const direction = String(req.query.direction || '') || undefined;
  const limit = String(req.query.limit || '') || undefined;
  const offset = String(req.query.offset || '') || undefined;
  
  const logs = db.getLogs(
    id,
    undefined,
    direction as 'tx' | 'rx' | undefined,
    limit ? parseInt(limit, 10) : 100,
    offset ? parseInt(offset, 10) : 0
  );
  const total = db.getLogCount(id);
  
  res.json({ logs, total });
});

app.get('/api/logs', authMiddleware, (req, res) => {
  const sessionId = String(req.query.sessionId || '') || undefined;
  const connId = String(req.query.connId || '') || undefined;
  const direction = String(req.query.direction || '') || undefined;
  const limit = String(req.query.limit || '') || undefined;
  const offset = String(req.query.offset || '') || undefined;
  
  const logs = db.getLogs(
    sessionId,
    connId,
    direction as 'tx' | 'rx' | undefined,
    limit ? parseInt(limit, 10) : 100,
    offset ? parseInt(offset, 10) : 0
  );
  const total = db.getLogCount(sessionId);
  
  res.json({ logs, total });
});

app.get('/api/config', (req, res) => {
  res.json({
    authRequired: config.authToken !== null,
    ssrfAllowlist: config.ssrfAllowlist,
    maxPayloadSize: config.maxPayloadSize,
    idleTimeout: config.idleTimeout,
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Serve static files in production
// Try multiple locations for static files
let staticPath = join(__dirname, '../web');  // Production: copied to dist/web
if (!existsSync(staticPath)) {
  staticPath = join(__dirname, '../../web/dist');  // Dev: in web/dist
}
if (existsSync(staticPath)) {
  app.use(express.static(staticPath));
  app.get('*', (req, res) => {
    if (!req.path.startsWith('/api') && !req.path.startsWith('/ws')) {
      res.sendFile(join(staticPath, 'index.html'));
    }
  });
}

// Create HTTP server
const server = createServer(app);

// Setup WebSocket
setupWebSocket(server);

// Start echo server for testing
if (process.env.ENABLE_ECHO_SERVER !== 'false') {
  startEchoServer();
}

// Start server
server.listen(config.port, '0.0.0.0', () => {
  console.log(`TCP Relay Server running on http://0.0.0.0:${config.port}`);
  console.log(`WebSocket endpoint: ws://0.0.0.0:${config.port}/ws`);
  if (config.authToken) {
    console.log('Authentication: ENABLED');
  } else {
    console.log('Authentication: DISABLED (set AUTH_TOKEN to enable)');
  }
  if (config.ssrfAllowlist.length > 0) {
    console.log(`SSRF Allowlist: ${config.ssrfAllowlist.join(', ')}`);
  } else {
    console.log('SSRF Allowlist: DISABLED (all hosts allowed)');
  }
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('Received SIGTERM, shutting down...');
  server.close(() => {
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('Received SIGINT, shutting down...');
  server.close(() => {
    process.exit(0);
  });
});
