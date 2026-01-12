import { useStore } from '../hooks/useStore';
import './SessionInfo.css';

interface Props {
  onClose: () => void;
  onReconnect: () => void;
  onCloseConnection: (connId: string) => void;
}

export function SessionInfo({ onClose, onReconnect, onCloseConnection }: Props) {
  const sessions = useStore((s) => s.sessions);
  const serverConnections = useStore((s) => s.serverConnections);
  const selectedSessionId = useStore((s) => s.selectedSessionId);
  const selectedConnId = useStore((s) => s.selectedConnId);

  const session = sessions.find((s) => s.id === selectedSessionId);

  if (!session) {
    return (
      <div className="session-info">
        <div className="session-info-empty">Select a session to view details</div>
      </div>
    );
  }

  const conns = serverConnections.get(session.id) || [];
  const selectedConn = selectedConnId ? conns.find((c) => c.id === selectedConnId) : null;

  // const isConnected = session.status === 'connected' || session.status === 'listening';

  return (
    <div className="session-info">
      <div className="session-info-header">
        <h3>
          {session.mode === 'client'
            ? `🔌 ${session.remoteHost}:${session.remotePort}`
            : `📡 :${session.listenPort}`}
        </h3>
        <div className="session-info-actions">
          {session.mode === 'client' && session.status !== 'connected' && (
            <button onClick={onReconnect} className="reconnect-btn">
              Reconnect
            </button>
          )}
          <button onClick={onClose} className="close-session-btn">
            {session.mode === 'client' ? 'Disconnect' : 'Stop'}
          </button>
        </div>
      </div>

      <div className="session-info-details">
        <div className="detail-row">
          <span className="label">Status:</span>
          <span className={`status-value status-${session.status}`}>{session.status}</span>
        </div>
        <div className="detail-row">
          <span className="label">Mode:</span>
          <span className="value">{session.mode}</span>
        </div>
        <div className="detail-row">
          <span className="label">Framing:</span>
          <span className="value">{session.framing}</span>
        </div>
        <div className="detail-row">
          <span className="label">Encoding:</span>
          <span className="value">{session.encoding}</span>
        </div>
        <div className="detail-row">
          <span className="label">Created:</span>
          <span className="value">{new Date(session.createdAt).toLocaleString()}</span>
        </div>
        {session.error && (
          <div className="detail-row error">
            <span className="label">Error:</span>
            <span className="value">{session.error}</span>
          </div>
        )}
      </div>

      {selectedConn && (
        <div className="connection-info">
          <h4>Selected Connection</h4>
          <div className="detail-row">
            <span className="label">Remote:</span>
            <span className="value">{selectedConn.remoteAddr}:{selectedConn.remotePort}</span>
          </div>
          <div className="detail-row">
            <span className="label">Status:</span>
            <span className={`status-value status-${selectedConn.status}`}>{selectedConn.status}</span>
          </div>
          {selectedConn.status === 'connected' && (
            <button
              className="close-conn-btn"
              onClick={() => onCloseConnection(selectedConn.id)}
            >
              Close Connection
            </button>
          )}
        </div>
      )}
    </div>
  );
}
