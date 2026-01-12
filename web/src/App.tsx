import { useState, useEffect, useCallback } from 'react';
import { useWebSocket } from './hooks/useWebSocket';
import { useStore } from './hooks/useStore';
import { SessionList } from './components/SessionList';
import { LogViewer } from './components/LogViewer';
import { SendPanel } from './components/SendPanel';
import { SessionInfo } from './components/SessionInfo';
import { CreateSessionModal } from './components/CreateSessionModal';
import { SettingsModal } from './components/SettingsModal';
import type { Session, LogEntry, ServerConnection } from './types';
import './App.css';

function App() {
  const serverUrl = useStore((s) => s.serverUrl);
  const authToken = useStore((s) => s.authToken);
  const setSessions = useStore((s) => s.setSessions);
  const addSession = useStore((s) => s.addSession);
  const updateSessionStatus = useStore((s) => s.updateSessionStatus);
  const addLog = useStore((s) => s.addLog);
  const setLogs = useStore((s) => s.setLogs);
  const addServerConnection = useStore((s) => s.addServerConnection);
  const removeServerConnection = useStore((s) => s.removeServerConnection);
  const removeSession = useStore((s) => s.removeSession);
  const selectedSessionId = useStore((s) => s.selectedSessionId);
  const selectedConnId = useStore((s) => s.selectedConnId);
  const setSelectedSession = useStore((s) => s.setSelectedSession);

  const { connected, authenticated, authRequired, send, subscribe } = useWebSocket(
    serverUrl,
    authToken
  );

  const [showCreateClient, setShowCreateClient] = useState(false);
  const [showCreateServer, setShowCreateServer] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  // Subscribe to WebSocket events
  useEffect(() => {
    const unsubStatus = subscribe('session.status', (msg) => {
      const { sessionId, status, error } = msg.payload;
      updateSessionStatus(sessionId, status, error);
    });

    const unsubRecv = subscribe('tcp.recv', (msg) => {
      const log = msg.payload as LogEntry;
      addLog(log);
    });

    const unsubConnOpen = subscribe('server.conn.open', (msg) => {
      const conn = msg.payload as ServerConnection;
      addServerConnection(conn);
    });

    const unsubConnClose = subscribe('server.conn.close', (msg) => {
      const { connId } = msg.payload;
      removeServerConnection(connId);
    });

    const unsubDeleted = subscribe('session.deleted', (msg) => {
      const { sessionId } = msg.payload;
      removeSession(sessionId);
    });

    return () => {
      unsubStatus();
      unsubRecv();
      unsubDeleted();
      unsubConnOpen();
      unsubConnClose();
    };
  }, [subscribe, updateSessionStatus, addLog, addServerConnection, removeServerConnection, removeSession]);

  // Fetch sessions on connect
  useEffect(() => {
    if (connected && authenticated) {
      send({ type: 'session.list' }).then((msg) => {
        setSessions(msg.payload.sessions || []);
      });
    }
  }, [connected, authenticated, send, setSessions]);

  // Fetch logs when session changes
  useEffect(() => {
    if (connected && authenticated && selectedSessionId) {
      send({
        type: 'logs.query',
        payload: {
          sessionId: selectedSessionId,
          connId: selectedConnId,
          limit: 500,
        },
      }).then((msg) => {
        setLogs((msg.payload.logs || []).reverse());
      });
    }
  }, [connected, authenticated, selectedSessionId, selectedConnId, send, setLogs]);

  const handleCreateClient = useCallback(
    async (params: { host: string; port: number; framing: string; encoding: string }) => {
      const msg = await send({
        type: 'session.create',
        payload: params,
      });

      if (msg.type === 'error') {
        throw new Error(msg.payload.message);
      }

      const session = msg.payload.session as Session;
      addSession(session);
      setSelectedSession(session.id);
    },
    [send, addSession, setSelectedSession]
  );

  const handleCreateServer = useCallback(
    async (params: { port: number; framing: string; encoding: string }) => {
      const msg = await send({
        type: 'server.listen',
        payload: params,
      });

      if (msg.type === 'error') {
        throw new Error(msg.payload.message);
      }

      const session = msg.payload.session as Session;
      addSession(session);
      setSelectedSession(session.id);
    },
    [send, addSession, setSelectedSession]
  );

  const handleCloseSession = useCallback(async () => {
    if (!selectedSessionId) return;
    await send({
      type: 'session.close',
      payload: { sessionId: selectedSessionId },
    });
    updateSessionStatus(selectedSessionId, 'disconnected');
  }, [selectedSessionId, send, updateSessionStatus]);

  const handleDeleteSession = useCallback(async (sessionId: string) => {
    const msg = await send({
      type: 'session.delete',
      payload: { sessionId },
    });
    if (msg.type !== 'error') {
      removeSession(sessionId);
    }
  }, [send, removeSession]);

  const handleReconnect = useCallback(async () => {
    if (!selectedSessionId) return;
    await send({
      type: 'tcp.connect',
      payload: { sessionId: selectedSessionId },
    });
  }, [selectedSessionId, send]);

  const handleCloseConnection = useCallback(
    async (connId: string) => {
      if (!selectedSessionId) return;
      await send({
        type: 'server.conn.close',
        payload: { sessionId: selectedSessionId, connId },
      });
    },
    [selectedSessionId, send]
  );

  const handleSend = useCallback(
    async (data: string, encoding: 'text' | 'hex') => {
      if (!selectedSessionId) return;

      const msg = await send({
        type: 'tcp.send',
        payload: {
          sessionId: selectedSessionId,
          connId: selectedConnId,
          data,
          encoding,
        },
      });

      if (msg.type === 'error') {
        throw new Error(msg.payload.message);
      }
    },
    [selectedSessionId, selectedConnId, send]
  );

  const isReady = connected && (!authRequired || authenticated);

  return (
    <div className="app">
      <header className="app-header">
        <h1>🔌 TCP Relay</h1>
        <div className="header-status">
          <span className={`connection-status ${connected ? 'connected' : 'disconnected'}`}>
            {connected ? 'Connected' : 'Disconnected'}
          </span>
          {authRequired && (
            <span className={`auth-badge ${authenticated ? 'authenticated' : 'not-authenticated'}`}>
              {authenticated ? 'Authenticated' : 'Auth Required'}
            </span>
          )}
          <button className="settings-btn" onClick={() => setShowSettings(true)}>
            ⚙️
          </button>
        </div>
      </header>

      <main className="app-main">
        <aside className="sidebar">
          <SessionList
            onCreateClient={() => setShowCreateClient(true)}
            onCreateServer={() => setShowCreateServer(true)}
            onDeleteSession={handleDeleteSession}
          />
        </aside>

        <section className="content">
          <SessionInfo
            onClose={handleCloseSession}
            onReconnect={handleReconnect}
            onCloseConnection={handleCloseConnection}
          />
          <LogViewer />
          <SendPanel onSend={handleSend} disabled={!isReady} />
        </section>
      </main>

      {showCreateClient && (
        <CreateSessionModal
          type="client"
          onClose={() => setShowCreateClient(false)}
          onCreate={handleCreateClient}
        />
      )}

      {showCreateServer && (
        <CreateSessionModal
          type="server"
          onClose={() => setShowCreateServer(false)}
          onCreate={handleCreateServer}
        />
      )}

      {showSettings && (
        <SettingsModal
          onClose={() => setShowSettings(false)}
          connected={connected}
          authenticated={authenticated}
          authRequired={authRequired}
        />
      )}
    </div>
  );
}

export default App;
