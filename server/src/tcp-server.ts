import * as net from 'net';
import { v4 as uuidv4 } from 'uuid';
import { config } from './config.js';
import * as db from './db.js';
import type { Session, ServerConnection, Encoding, Framing, LogEntry } from './types.js';

export interface TcpServerSession {
  session: Session;
  server: net.Server | null;
  connections: Map<string, TcpServerConnection>;
  onData: (log: LogEntry) => void;
  onStatus: (status: Session['status'], error?: string) => void;
  onConnOpen: (conn: ServerConnection) => void;
  onConnClose: (connId: string) => void;
}

export interface TcpServerConnection {
  conn: ServerConnection;
  socket: net.Socket;
  buffer: Buffer;
}

const activeSessions = new Map<string, TcpServerSession>();

export function createServerSession(
  port: number,
  framing: Framing = 'raw',
  encoding: Encoding = 'text',
  onData: (log: LogEntry) => void,
  onStatus: (status: Session['status'], error?: string) => void,
  onConnOpen: (conn: ServerConnection) => void,
  onConnClose: (connId: string) => void
): Session | { error: string } {
  // Check if port is already in use by another session
  for (const [, s] of activeSessions) {
    if (s.session.listenPort === port && s.session.status === 'listening') {
      return { error: `Port ${port} is already in use` };
    }
  }

  const session: Session = {
    id: uuidv4(),
    mode: 'server',
    listenPort: port,
    status: 'connecting',
    createdAt: new Date().toISOString(),
    framing,
    encoding,
  };

  db.createSession(session);

  const serverSession: TcpServerSession = {
    session,
    server: null,
    connections: new Map(),
    onData,
    onStatus,
    onConnOpen,
    onConnClose,
  };

  activeSessions.set(session.id, serverSession);
  startListening(serverSession);

  return session;
}

function startListening(serverSession: TcpServerSession): void {
  const { session, onStatus, onConnOpen, onConnClose, onData } = serverSession;
  const server = net.createServer();
  serverSession.server = server;

  server.on('listening', () => {
    session.status = 'listening';
    db.updateSessionStatus(session.id, 'listening');
    onStatus('listening');
    console.log(`[${session.id}] Listening on port ${session.listenPort}`);
  });

  server.on('connection', (socket: net.Socket) => {
    const connId = uuidv4();
    const remoteAddr = socket.remoteAddress || 'unknown';
    const remotePort = socket.remotePort || 0;

    const conn: ServerConnection = {
      id: connId,
      sessionId: session.id,
      remoteAddr,
      remotePort,
      connectedAt: new Date().toISOString(),
      status: 'connected',
    };

    db.createServerConnection(conn);

    const tcpConn: TcpServerConnection = {
      conn,
      socket,
      buffer: Buffer.alloc(0),
    };

    serverSession.connections.set(connId, tcpConn);
    onConnOpen(conn);
    console.log(`[${session.id}] New connection ${connId} from ${remoteAddr}:${remotePort}`);

    let idleTimer: NodeJS.Timeout | null = null;
    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        console.log(`[${connId}] Idle timeout, closing connection`);
        socket.destroy();
      }, config.idleTimeout);
    };

    resetIdleTimer();

    socket.on('data', (data: Buffer) => {
      resetIdleTimer();
      handleIncomingData(serverSession, tcpConn, data);
    });

    socket.on('close', () => {
      if (idleTimer) clearTimeout(idleTimer);
      conn.status = 'disconnected';
      db.updateServerConnectionStatus(connId, 'disconnected');
      serverSession.connections.delete(connId);
      onConnClose(connId);
      console.log(`[${connId}] Connection closed`);
    });

    socket.on('error', (err) => {
      if (idleTimer) clearTimeout(idleTimer);
      console.error(`[${connId}] Connection error:`, err.message);
      socket.destroy();
    });
  });

  server.on('error', (err) => {
    session.status = 'error';
    session.error = err.message;
    db.updateSessionStatus(session.id, 'error', err.message);
    onStatus('error', err.message);
    console.error(`[${session.id}] Server error:`, err.message);
  });

  server.on('close', () => {
    if (session.status !== 'error') {
      session.status = 'disconnected';
      db.updateSessionStatus(session.id, 'disconnected');
      onStatus('disconnected');
    }
    console.log(`[${session.id}] Server closed`);
  });

  server.listen(session.listenPort, '0.0.0.0');
}

function handleIncomingData(
  serverSession: TcpServerSession,
  tcpConn: TcpServerConnection,
  data: Buffer
): void {
  const { session } = serverSession;

  if (session.framing === 'newline') {
    tcpConn.buffer = Buffer.concat([tcpConn.buffer, data]);
    let newlineIndex;
    while ((newlineIndex = tcpConn.buffer.indexOf(10)) !== -1) {
      const line = tcpConn.buffer.subarray(0, newlineIndex);
      tcpConn.buffer = tcpConn.buffer.subarray(newlineIndex + 1);
      createAndEmitLog(serverSession, tcpConn, line, 'rx');
    }
  } else {
    createAndEmitLog(serverSession, tcpConn, data, 'rx');
  }
}

function createAndEmitLog(
  serverSession: TcpServerSession,
  tcpConn: TcpServerConnection,
  data: Buffer,
  direction: 'tx' | 'rx'
): void {
  const { session, onData } = serverSession;
  const { conn, socket } = tcpConn;

  const localAddr = socket.localAddress || '0.0.0.0';
  const localPort = socket.localPort || session.listenPort!;

  const logEntry: Omit<LogEntry, 'id'> = {
    sessionId: session.id,
    mode: 'server',
    connId: conn.id,
    direction,
    timestamp: new Date().toISOString(),
    payloadRaw: data.toString('base64'),
    payloadText: tryDecodeText(data),
    encoding: session.encoding,
    byteLength: data.length,
    remoteAddr: conn.remoteAddr,
    remotePort: conn.remotePort,
    localAddr,
    localPort,
  };

  const id = db.insertLog(logEntry);
  onData({ ...logEntry, id });
}

function tryDecodeText(data: Buffer): string | null {
  try {
    const text = data.toString('utf-8');
    if (/^[\x20-\x7E\t\n\r]*$/.test(text)) {
      return text;
    }
    return null;
  } catch {
    return null;
  }
}

export function sendToConnection(
  sessionId: string,
  connId: string,
  data: string,
  encoding: Encoding
): { success: boolean; error?: string } {
  const serverSession = activeSessions.get(sessionId);
  if (!serverSession) {
    return { success: false, error: 'Session not found' };
  }

  const tcpConn = serverSession.connections.get(connId);
  if (!tcpConn) {
    return { success: false, error: 'Connection not found' };
  }

  let buffer: Buffer;
  try {
    if (encoding === 'hex') {
      buffer = Buffer.from(data.replace(/\s/g, ''), 'hex');
    } else {
      buffer = Buffer.from(data, 'utf-8');
    }
  } catch (err) {
    return { success: false, error: 'Invalid data format' };
  }

  if (buffer.length > config.maxPayloadSize) {
    return { success: false, error: `Payload exceeds max size (${config.maxPayloadSize} bytes)` };
  }

  tcpConn.socket.write(buffer);
  createAndEmitLog(serverSession, tcpConn, buffer, 'tx');

  return { success: true };
}

export function closeConnection(
  sessionId: string,
  connId: string
): { success: boolean; error?: string } {
  const serverSession = activeSessions.get(sessionId);
  if (!serverSession) {
    return { success: false, error: 'Session not found' };
  }

  const tcpConn = serverSession.connections.get(connId);
  if (!tcpConn) {
    return { success: false, error: 'Connection not found' };
  }

  tcpConn.socket.destroy();
  return { success: true };
}

export function stopServer(sessionId: string): { success: boolean; error?: string } {
  const serverSession = activeSessions.get(sessionId);
  if (!serverSession) {
    return { success: false, error: 'Session not found' };
  }

  // Close all connections
  for (const [, tcpConn] of serverSession.connections) {
    tcpConn.socket.destroy();
  }

  if (serverSession.server) {
    serverSession.server.close();
  }

  activeSessions.delete(sessionId);
  return { success: true };
}

export function getActiveSession(sessionId: string): TcpServerSession | undefined {
  return activeSessions.get(sessionId);
}

export function getAllActiveSessions(): TcpServerSession[] {
  return Array.from(activeSessions.values());
}

export function getConnectionsForSession(sessionId: string): ServerConnection[] {
  const serverSession = activeSessions.get(sessionId);
  if (!serverSession) {
    return [];
  }
  return Array.from(serverSession.connections.values()).map(tc => tc.conn);
}
