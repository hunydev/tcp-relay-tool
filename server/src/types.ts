// Common types for TCP Relay

export type Direction = 'tx' | 'rx';
export type Mode = 'client' | 'server';
export type Encoding = 'text' | 'hex';
export type Framing = 'raw' | 'newline';

export interface LogEntry {
  id: number;
  sessionId: string;
  mode: Mode;
  connId: string | null;
  direction: Direction;
  timestamp: string;
  payloadRaw: string; // base64
  payloadText: string | null;
  encoding: Encoding;
  byteLength: number;
  remoteAddr: string;
  remotePort: number;
  localAddr: string;
  localPort: number;
}

export interface Session {
  id: string;
  mode: Mode;
  remoteHost?: string;
  remotePort?: number;
  listenPort?: number;
  status: 'connecting' | 'connected' | 'listening' | 'disconnected' | 'error';
  createdAt: string;
  framing: Framing;
  encoding: Encoding;
  error?: string;
}

export interface ServerConnection {
  id: string;
  sessionId: string;
  remoteAddr: string;
  remotePort: number;
  connectedAt: string;
  status: 'connected' | 'disconnected';
}

// WebSocket Message Types
export type WSMessageType =
  | 'auth'
  | 'auth.result'
  | 'session.create'
  | 'session.close'
  | 'session.delete'
  | 'session.deleted'
  | 'session.list'
  | 'session.status'
  | 'tcp.connect'
  | 'tcp.disconnect'
  | 'tcp.send'
  | 'tcp.recv'
  | 'tcp.error'
  | 'server.listen'
  | 'server.stop'
  | 'server.conn.open'
  | 'server.conn.close'
  | 'server.conn.list'
  | 'logs.query'
  | 'logs.result'
  | 'error';

export interface WSMessage {
  type: WSMessageType;
  requestId?: string;
  payload?: any;
}

// Client -> Server messages
export interface CreateClientSessionRequest {
  host: string;
  port: number;
  framing?: Framing;
  encoding?: Encoding;
}

export interface CreateServerSessionRequest {
  port: number;
  framing?: Framing;
  encoding?: Encoding;
}

export interface SendDataRequest {
  sessionId: string;
  connId?: string; // for server mode
  data: string; // text or hex string
  encoding: Encoding;
}

export interface LogsQueryRequest {
  sessionId?: string;
  connId?: string;
  direction?: Direction;
  limit?: number;
  offset?: number;
}
