import { useStore } from '../hooks/useStore';
import type { Session, ServerConnection } from '../types';
import './SessionList.css';

interface Props {
  onCreateClient: () => void;
  onCreateServer: () => void;
  onDeleteSession: (sessionId: string) => void;
}

export function SessionList({ onCreateClient, onCreateServer, onDeleteSession }: Props) {
  const sessions = useStore((s) => s.sessions);
  const serverConnections = useStore((s) => s.serverConnections);
  const selectedSessionId = useStore((s) => s.selectedSessionId);
  const selectedConnId = useStore((s) => s.selectedConnId);
  const setSelectedSession = useStore((s) => s.setSelectedSession);

  const clientSessions = sessions.filter((s) => s.mode === 'client');
  const serverSessions = sessions.filter((s) => s.mode === 'server');

  const getStatusColor = (status: Session['status']) => {
    switch (status) {
      case 'connected':
      case 'listening':
        return 'status-green';
      case 'connecting':
        return 'status-yellow';
      case 'disconnected':
        return 'status-gray';
      case 'error':
        return 'status-red';
      default:
        return 'status-gray';
    }
  };

  const getConnStatusColor = (status: ServerConnection['status']) => {
    return status === 'connected' ? 'status-green' : 'status-gray';
  };

  const handleDelete = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    // Simple confirmation - could be replaced with a modal later
    onDeleteSession(sessionId);
  };

  return (
    <div className="session-list">
      <div className="session-list-header">
        <h2>Sessions</h2>
        <div className="session-list-actions">
          <button onClick={onCreateClient} title="New Client Connection">
            <span>+🔌</span>
          </button>
          <button onClick={onCreateServer} title="New Server Listener">
            <span>+📡</span>
          </button>
        </div>
      </div>

      <div className="session-group">
        <h3>🔌 Client Sessions</h3>
        {clientSessions.length === 0 ? (
          <div className="empty">No client sessions</div>
        ) : (
          <ul>
            {clientSessions.map((session) => (
              <li
                key={session.id}
                className={selectedSessionId === session.id && !selectedConnId ? 'selected' : ''}
                onClick={() => setSelectedSession(session.id)}
              >
                <span className={`status-dot ${getStatusColor(session.status)}`} />
                <span className="session-name">
                  {session.remoteHost}:{session.remotePort}
                </span>
                <span className="session-status">{session.status}</span>
                <button 
                  className="delete-btn" 
                  onClick={(e) => handleDelete(e, session.id)}
                  title="Delete session"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="session-group">
        <h3>📡 Server Listeners</h3>
        {serverSessions.length === 0 ? (
          <div className="empty">No server listeners</div>
        ) : (
          <ul>
            {serverSessions.map((session) => {
              const conns = serverConnections.get(session.id) || [];
              return (
                <li key={session.id} className="server-session">
                  <div
                    className={`session-item ${selectedSessionId === session.id && !selectedConnId ? 'selected' : ''}`}
                    onClick={() => setSelectedSession(session.id)}
                  >
                    <span className={`status-dot ${getStatusColor(session.status)}`} />
                    <span className="session-name">:{session.listenPort}</span>
                    <span className="session-status">{session.status}</span>
                    <button 
                      className="delete-btn" 
                      onClick={(e) => handleDelete(e, session.id)}
                      title="Delete session"
                    >
                      ×
                    </button>
                  </div>
                  {conns.length > 0 && (
                    <ul className="connections-list">
                      {conns.map((conn) => (
                        <li
                          key={conn.id}
                          className={selectedConnId === conn.id ? 'selected' : ''}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedSession(session.id, conn.id);
                          }}
                        >
                          <span className={`status-dot ${getConnStatusColor(conn.status)}`} />
                          <span className="conn-name">
                            {conn.remoteAddr}:{conn.remotePort}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
