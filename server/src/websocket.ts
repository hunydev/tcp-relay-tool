import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';
import { config } from './config.js';
import * as tcpClient from './tcp-client.js';
import * as tcpServer from './tcp-server.js';
import * as db from './db.js';
import type {
  WSMessage,
  CreateClientSessionRequest,
  CreateServerSessionRequest,
  SendDataRequest,
  LogsQueryRequest,
  LogEntry,
  Session,
  ServerConnection,
} from './types.js';

interface AuthenticatedClient {
  ws: WebSocket;
  authenticated: boolean;
  sessionSubscriptions: Set<string>;
}

const clients = new Map<WebSocket, AuthenticatedClient>();

export function setupWebSocket(server: Server): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket) => {
    console.log('[WS] New client connected');
    
    const client: AuthenticatedClient = {
      ws,
      authenticated: config.authToken === null, // Auto-auth if no token required
      sessionSubscriptions: new Set(),
    };
    clients.set(ws, client);

    // Send auth required status
    send(ws, {
      type: 'auth.result',
      payload: {
        required: config.authToken !== null,
        authenticated: client.authenticated,
      },
    });

    ws.on('message', (data: Buffer) => {
      try {
        const message: WSMessage = JSON.parse(data.toString());
        handleMessage(client, message);
      } catch (err) {
        send(ws, {
          type: 'error',
          payload: { message: 'Invalid JSON' },
        });
      }
    });

    ws.on('close', () => {
      console.log('[WS] Client disconnected');
      clients.delete(ws);
    });

    ws.on('error', (err) => {
      console.error('[WS] Client error:', err.message);
    });
  });

  return wss;
}

function send(ws: WebSocket, message: WSMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

function broadcast(message: WSMessage, sessionId?: string): void {
  for (const [, client] of clients) {
    if (!client.authenticated) continue;
    if (sessionId && !client.sessionSubscriptions.has(sessionId)) continue;
    send(client.ws, message);
  }
}

function handleMessage(client: AuthenticatedClient, message: WSMessage): void {
  const { ws } = client;

  // Handle auth first
  if (message.type === 'auth') {
    if (config.authToken === null) {
      client.authenticated = true;
    } else {
      client.authenticated = message.payload?.token === config.authToken;
    }
    send(ws, {
      type: 'auth.result',
      requestId: message.requestId,
      payload: {
        authenticated: client.authenticated,
      },
    });
    return;
  }

  // Require auth for all other operations
  if (!client.authenticated) {
    send(ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: 'Not authenticated' },
    });
    return;
  }

  switch (message.type) {
    case 'session.list':
      handleSessionList(client, message);
      break;
    case 'session.create':
      handleSessionCreate(client, message);
      break;
    case 'session.close':
      handleSessionClose(client, message);
      break;
    case 'session.delete':
      handleSessionDelete(client, message);
      break;
    case 'tcp.send':
      handleTcpSend(client, message);
      break;
    case 'tcp.connect':
      handleTcpReconnect(client, message);
      break;
    case 'server.listen':
      handleServerListen(client, message);
      break;
    case 'server.stop':
      handleServerStop(client, message);
      break;
    case 'server.conn.close':
      handleServerConnClose(client, message);
      break;
    case 'server.conn.list':
      handleServerConnList(client, message);
      break;
    case 'logs.query':
      handleLogsQuery(client, message);
      break;
    default:
      send(ws, {
        type: 'error',
        requestId: message.requestId,
        payload: { message: `Unknown message type: ${message.type}` },
      });
  }
}

function handleSessionList(client: AuthenticatedClient, message: WSMessage): void {
  const sessions = db.getAllSessions();
  send(client.ws, {
    type: 'session.list',
    requestId: message.requestId,
    payload: { sessions },
  });
}

function handleSessionCreate(client: AuthenticatedClient, message: WSMessage): void {
  const payload = message.payload as CreateClientSessionRequest;
  
  if (!payload.host || !payload.port) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: 'host and port are required' },
    });
    return;
  }

  const result = tcpClient.createClientSession(
    payload.host,
    payload.port,
    payload.framing || 'raw',
    payload.encoding || 'text',
    (log: LogEntry) => {
      broadcast({ type: 'tcp.recv', payload: log }, log.sessionId);
    },
    (status: Session['status'], error?: string) => {
      broadcast({ type: 'session.status', payload: { sessionId: result && 'id' in result ? (result as Session).id : '', status, error } });
    }
  );

  if ('error' in result) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: result.error },
    });
    return;
  }

  client.sessionSubscriptions.add(result.id);
  send(client.ws, {
    type: 'session.create',
    requestId: message.requestId,
    payload: { session: result },
  });

  // Broadcast to all clients
  broadcast({ type: 'session.status', payload: { sessionId: result.id, status: result.status } });
}

function handleSessionClose(client: AuthenticatedClient, message: WSMessage): void {
  const { sessionId } = message.payload || {};
  
  if (!sessionId) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: 'sessionId is required' },
    });
    return;
  }

  // Try to close active session first (in-memory)
  let closedActive = false;
  let result = tcpClient.closeSession(sessionId);
  if (result.success) {
    closedActive = true;
  } else {
    result = tcpServer.stopServer(sessionId);
    if (result.success) {
      closedActive = true;
    }
  }

  // Update DB status regardless
  const session = db.getSession(sessionId);
  if (session) {
    db.updateSessionStatus(sessionId, 'disconnected');
  } else if (!closedActive) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: 'Session not found' },
    });
    return;
  }

  send(client.ws, {
    type: 'session.close',
    requestId: message.requestId,
    payload: { sessionId },
  });

  broadcast({ type: 'session.status', payload: { sessionId, status: 'disconnected' } });
}

function handleSessionDelete(client: AuthenticatedClient, message: WSMessage): void {
  const { sessionId } = message.payload || {};
  
  if (!sessionId) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: 'sessionId is required' },
    });
    return;
  }

  // First close any active connections
  tcpClient.closeSession(sessionId);
  tcpServer.stopServer(sessionId);

  // Delete from database
  const session = db.getSession(sessionId);
  if (!session) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: 'Session not found' },
    });
    return;
  }

  db.deleteSession(sessionId);

  send(client.ws, {
    type: 'session.delete',
    requestId: message.requestId,
    payload: { sessionId },
  });

  broadcast({ type: 'session.deleted', payload: { sessionId } });
}

function handleTcpSend(client: AuthenticatedClient, message: WSMessage): void {
  const payload = message.payload as SendDataRequest;
  
  if (!payload.sessionId || !payload.data) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: 'sessionId and data are required' },
    });
    return;
  }

  let result;
  if (payload.connId) {
    // Server mode - send to specific connection
    result = tcpServer.sendToConnection(
      payload.sessionId,
      payload.connId,
      payload.data,
      payload.encoding || 'text'
    );
  } else {
    // Client mode
    result = tcpClient.sendData(
      payload.sessionId,
      payload.data,
      payload.encoding || 'text'
    );
  }

  if (!result.success) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: result.error },
    });
    return;
  }

  send(client.ws, {
    type: 'tcp.send',
    requestId: message.requestId,
    payload: { success: true },
  });
}

function handleTcpReconnect(client: AuthenticatedClient, message: WSMessage): void {
  const { sessionId } = message.payload || {};
  
  if (!sessionId) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: 'sessionId is required' },
    });
    return;
  }

  const result = tcpClient.reconnectSession(sessionId);
  
  if (!result.success) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: result.error },
    });
    return;
  }

  send(client.ws, {
    type: 'tcp.connect',
    requestId: message.requestId,
    payload: { sessionId },
  });
}

function handleServerListen(client: AuthenticatedClient, message: WSMessage): void {
  const payload = message.payload as CreateServerSessionRequest;
  
  if (!payload.port) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: 'port is required' },
    });
    return;
  }

  const result = tcpServer.createServerSession(
    payload.port,
    payload.framing || 'raw',
    payload.encoding || 'text',
    (log: LogEntry) => {
      broadcast({ type: 'tcp.recv', payload: log }, log.sessionId);
    },
    (status: Session['status'], error?: string) => {
      broadcast({ type: 'session.status', payload: { sessionId: result && 'id' in result ? (result as Session).id : '', status, error } });
    },
    (conn: ServerConnection) => {
      broadcast({ type: 'server.conn.open', payload: conn });
    },
    (connId: string) => {
      broadcast({ type: 'server.conn.close', payload: { connId } });
    }
  );

  if ('error' in result) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: result.error },
    });
    return;
  }

  client.sessionSubscriptions.add(result.id);
  send(client.ws, {
    type: 'server.listen',
    requestId: message.requestId,
    payload: { session: result },
  });
}

function handleServerStop(client: AuthenticatedClient, message: WSMessage): void {
  const { sessionId } = message.payload || {};
  
  if (!sessionId) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: 'sessionId is required' },
    });
    return;
  }

  const result = tcpServer.stopServer(sessionId);
  
  if (!result.success) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: result.error },
    });
    return;
  }

  send(client.ws, {
    type: 'server.stop',
    requestId: message.requestId,
    payload: { sessionId },
  });
}

function handleServerConnClose(client: AuthenticatedClient, message: WSMessage): void {
  const { sessionId, connId } = message.payload || {};
  
  if (!sessionId || !connId) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: 'sessionId and connId are required' },
    });
    return;
  }

  const result = tcpServer.closeConnection(sessionId, connId);
  
  if (!result.success) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: result.error },
    });
    return;
  }

  send(client.ws, {
    type: 'server.conn.close',
    requestId: message.requestId,
    payload: { connId },
  });
}

function handleServerConnList(client: AuthenticatedClient, message: WSMessage): void {
  const { sessionId } = message.payload || {};
  
  if (!sessionId) {
    send(client.ws, {
      type: 'error',
      requestId: message.requestId,
      payload: { message: 'sessionId is required' },
    });
    return;
  }

  const connections = tcpServer.getConnectionsForSession(sessionId);
  
  send(client.ws, {
    type: 'server.conn.list',
    requestId: message.requestId,
    payload: { connections },
  });
}

function handleLogsQuery(client: AuthenticatedClient, message: WSMessage): void {
  const payload = (message.payload || {}) as LogsQueryRequest;
  
  const logs = db.getLogs(
    payload.sessionId,
    payload.connId,
    payload.direction,
    payload.limit || 100,
    payload.offset || 0
  );
  
  const total = db.getLogCount(payload.sessionId);

  send(client.ws, {
    type: 'logs.result',
    requestId: message.requestId,
    payload: { logs, total },
  });
}
