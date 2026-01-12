import * as net from 'net';
import { v4 as uuidv4 } from 'uuid';
import { config, isHostAllowed } from './config.js';
import * as db from './db.js';
import type { Session, Encoding, Framing, LogEntry } from './types.js';

export interface TcpClientSession {
  session: Session;
  socket: net.Socket | null;
  buffer: Buffer;
  onData: (log: LogEntry) => void;
  onStatus: (status: Session['status'], error?: string) => void;
}

const activeSessions = new Map<string, TcpClientSession>();

export function createClientSession(
  host: string,
  port: number,
  framing: Framing = 'raw',
  encoding: Encoding = 'text',
  onData: (log: LogEntry) => void,
  onStatus: (status: Session['status'], error?: string) => void
): Session | { error: string } {
  // SSRF check
  if (!isHostAllowed(host, config.ssrfAllowlist)) {
    return { error: `Host ${host} is not in the allowlist` };
  }

  const session: Session = {
    id: uuidv4(),
    mode: 'client',
    remoteHost: host,
    remotePort: port,
    status: 'connecting',
    createdAt: new Date().toISOString(),
    framing,
    encoding,
  };

  db.createSession(session);

  const clientSession: TcpClientSession = {
    session,
    socket: null,
    buffer: Buffer.alloc(0),
    onData,
    onStatus,
  };

  activeSessions.set(session.id, clientSession);
  connectSession(clientSession);

  return session;
}

function connectSession(clientSession: TcpClientSession): void {
  const { session, onData, onStatus } = clientSession;
  const socket = new net.Socket();
  clientSession.socket = socket;

  let idleTimer: NodeJS.Timeout | null = null;

  const resetIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      console.log(`[${session.id}] Idle timeout, closing connection`);
      socket.destroy();
    }, config.idleTimeout);
  };

  socket.setTimeout(config.idleTimeout);

  socket.on('connect', () => {
    session.status = 'connected';
    db.updateSessionStatus(session.id, 'connected');
    onStatus('connected');
    resetIdleTimer();
    console.log(`[${session.id}] Connected to ${session.remoteHost}:${session.remotePort}`);
  });

  socket.on('data', (data: Buffer) => {
    resetIdleTimer();
    handleIncomingData(clientSession, data);
  });

  socket.on('close', () => {
    if (idleTimer) clearTimeout(idleTimer);
    session.status = 'disconnected';
    db.updateSessionStatus(session.id, 'disconnected');
    onStatus('disconnected');
    console.log(`[${session.id}] Connection closed`);
  });

  socket.on('error', (err) => {
    if (idleTimer) clearTimeout(idleTimer);
    session.status = 'error';
    session.error = err.message;
    db.updateSessionStatus(session.id, 'error', err.message);
    onStatus('error', err.message);
    console.error(`[${session.id}] Error:`, err.message);
  });

  socket.on('timeout', () => {
    console.log(`[${session.id}] Socket timeout`);
    socket.destroy();
  });

  socket.connect(session.remotePort!, session.remoteHost!);
}

function handleIncomingData(clientSession: TcpClientSession, data: Buffer): void {
  const { session, onData } = clientSession;

  if (session.framing === 'newline') {
    clientSession.buffer = Buffer.concat([clientSession.buffer, data]);
    let newlineIndex;
    while ((newlineIndex = clientSession.buffer.indexOf(10)) !== -1) {
      const line = clientSession.buffer.subarray(0, newlineIndex);
      clientSession.buffer = clientSession.buffer.subarray(newlineIndex + 1);
      createAndEmitLog(clientSession, line, 'rx');
    }
  } else {
    createAndEmitLog(clientSession, data, 'rx');
  }
}

function createAndEmitLog(
  clientSession: TcpClientSession,
  data: Buffer,
  direction: 'tx' | 'rx'
): void {
  const { session, socket, onData } = clientSession;
  
  const localAddr = socket?.localAddress || '0.0.0.0';
  const localPort = socket?.localPort || 0;

  const logEntry: Omit<LogEntry, 'id'> = {
    sessionId: session.id,
    mode: 'client',
    connId: null,
    direction,
    timestamp: new Date().toISOString(),
    payloadRaw: data.toString('base64'),
    payloadText: tryDecodeText(data),
    encoding: session.encoding,
    byteLength: data.length,
    remoteAddr: session.remoteHost!,
    remotePort: session.remotePort!,
    localAddr,
    localPort,
  };

  const id = db.insertLog(logEntry);
  onData({ ...logEntry, id });
}

function tryDecodeText(data: Buffer): string | null {
  try {
    const text = data.toString('utf-8');
    // Check if it's printable
    if (/^[\x20-\x7E\t\n\r]*$/.test(text)) {
      return text;
    }
    return null;
  } catch {
    return null;
  }
}

export function sendData(
  sessionId: string,
  data: string,
  encoding: Encoding
): { success: boolean; error?: string } {
  const clientSession = activeSessions.get(sessionId);
  if (!clientSession) {
    return { success: false, error: 'Session not found' };
  }

  const { session, socket } = clientSession;
  if (!socket || session.status !== 'connected') {
    return { success: false, error: 'Not connected' };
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

  socket.write(buffer);
  createAndEmitLog(clientSession, buffer, 'tx');

  return { success: true };
}

export function reconnectSession(sessionId: string): { success: boolean; error?: string } {
  const clientSession = activeSessions.get(sessionId);
  if (!clientSession) {
    return { success: false, error: 'Session not found' };
  }

  if (clientSession.socket) {
    clientSession.socket.destroy();
  }

  clientSession.session.status = 'connecting';
  clientSession.buffer = Buffer.alloc(0);
  db.updateSessionStatus(sessionId, 'connecting');
  clientSession.onStatus('connecting');

  connectSession(clientSession);
  return { success: true };
}

export function closeSession(sessionId: string): { success: boolean; error?: string } {
  const clientSession = activeSessions.get(sessionId);
  if (!clientSession) {
    return { success: false, error: 'Session not found' };
  }

  if (clientSession.socket) {
    clientSession.socket.destroy();
  }

  activeSessions.delete(sessionId);
  return { success: true };
}

export function getActiveSession(sessionId: string): TcpClientSession | undefined {
  return activeSessions.get(sessionId);
}

export function getAllActiveSessions(): TcpClientSession[] {
  return Array.from(activeSessions.values());
}
