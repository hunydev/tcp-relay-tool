import Database from 'better-sqlite3';
import { mkdirSync } from 'fs';
import { dirname } from 'path';
import type { LogEntry, Session, ServerConnection } from './types.js';
import { config } from './config.js';

const dbPath = `${config.dataDir}/tcp-relay.db`;
mkdirSync(dirname(dbPath), { recursive: true });

const db: Database.Database = new Database(dbPath);
db.pragma('journal_mode = WAL');

// Initialize schema
db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    mode TEXT NOT NULL,
    remoteHost TEXT,
    remotePort INTEGER,
    listenPort INTEGER,
    status TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    framing TEXT NOT NULL DEFAULT 'raw',
    encoding TEXT NOT NULL DEFAULT 'text',
    error TEXT
  );

  CREATE TABLE IF NOT EXISTS server_connections (
    id TEXT PRIMARY KEY,
    sessionId TEXT NOT NULL,
    remoteAddr TEXT NOT NULL,
    remotePort INTEGER NOT NULL,
    connectedAt TEXT NOT NULL,
    status TEXT NOT NULL,
    FOREIGN KEY (sessionId) REFERENCES sessions(id)
  );

  CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sessionId TEXT NOT NULL,
    mode TEXT NOT NULL,
    connId TEXT,
    direction TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    payloadRaw TEXT NOT NULL,
    payloadText TEXT,
    encoding TEXT NOT NULL,
    byteLength INTEGER NOT NULL,
    remoteAddr TEXT NOT NULL,
    remotePort INTEGER NOT NULL,
    localAddr TEXT NOT NULL,
    localPort INTEGER NOT NULL,
    FOREIGN KEY (sessionId) REFERENCES sessions(id)
  );

  CREATE INDEX IF NOT EXISTS idx_logs_session ON logs(sessionId);
  CREATE INDEX IF NOT EXISTS idx_logs_timestamp ON logs(timestamp DESC);
`);

// Session operations
export function createSession(session: Session): void {
  const stmt = db.prepare(`
    INSERT INTO sessions (id, mode, remoteHost, remotePort, listenPort, status, createdAt, framing, encoding, error)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    session.id,
    session.mode,
    session.remoteHost || null,
    session.remotePort || null,
    session.listenPort || null,
    session.status,
    session.createdAt,
    session.framing,
    session.encoding,
    session.error || null
  );
}

export function updateSessionStatus(id: string, status: Session['status'], error?: string): void {
  const stmt = db.prepare(`UPDATE sessions SET status = ?, error = ? WHERE id = ?`);
  stmt.run(status, error || null, id);
}

export function getSession(id: string): Session | undefined {
  const stmt = db.prepare(`SELECT * FROM sessions WHERE id = ?`);
  return stmt.get(id) as Session | undefined;
}

export function getAllSessions(): Session[] {
  const stmt = db.prepare(`SELECT * FROM sessions ORDER BY createdAt DESC`);
  return stmt.all() as Session[];
}

export function deleteSession(id: string): void {
  db.prepare(`DELETE FROM logs WHERE sessionId = ?`).run(id);
  db.prepare(`DELETE FROM server_connections WHERE sessionId = ?`).run(id);
  db.prepare(`DELETE FROM sessions WHERE id = ?`).run(id);
}

// Server connection operations
export function createServerConnection(conn: ServerConnection): void {
  const stmt = db.prepare(`
    INSERT INTO server_connections (id, sessionId, remoteAddr, remotePort, connectedAt, status)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  stmt.run(conn.id, conn.sessionId, conn.remoteAddr, conn.remotePort, conn.connectedAt, conn.status);
}

export function updateServerConnectionStatus(id: string, status: ServerConnection['status']): void {
  const stmt = db.prepare(`UPDATE server_connections SET status = ? WHERE id = ?`);
  stmt.run(status, id);
}

export function getServerConnections(sessionId: string): ServerConnection[] {
  const stmt = db.prepare(`SELECT * FROM server_connections WHERE sessionId = ? ORDER BY connectedAt DESC`);
  return stmt.all(sessionId) as ServerConnection[];
}

// Log operations
export function insertLog(log: Omit<LogEntry, 'id'>): number {
  const stmt = db.prepare(`
    INSERT INTO logs (sessionId, mode, connId, direction, timestamp, payloadRaw, payloadText, encoding, byteLength, remoteAddr, remotePort, localAddr, localPort)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    log.sessionId,
    log.mode,
    log.connId,
    log.direction,
    log.timestamp,
    log.payloadRaw,
    log.payloadText,
    log.encoding,
    log.byteLength,
    log.remoteAddr,
    log.remotePort,
    log.localAddr,
    log.localPort
  );
  return result.lastInsertRowid as number;
}

export function getLogs(
  sessionId?: string,
  connId?: string,
  direction?: 'tx' | 'rx',
  limit = 100,
  offset = 0
): LogEntry[] {
  let query = 'SELECT * FROM logs WHERE 1=1';
  const params: any[] = [];

  if (sessionId) {
    query += ' AND sessionId = ?';
    params.push(sessionId);
  }
  if (connId) {
    query += ' AND connId = ?';
    params.push(connId);
  }
  if (direction) {
    query += ' AND direction = ?';
    params.push(direction);
  }

  query += ' ORDER BY timestamp DESC, id DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);

  const stmt = db.prepare(query);
  return stmt.all(...params) as LogEntry[];
}

export function getLogCount(sessionId?: string): number {
  let query = 'SELECT COUNT(*) as count FROM logs';
  const params: any[] = [];
  
  if (sessionId) {
    query += ' WHERE sessionId = ?';
    params.push(sessionId);
  }
  
  const stmt = db.prepare(query);
  const result = stmt.get(...params) as { count: number };
  return result.count;
}

export default db;
