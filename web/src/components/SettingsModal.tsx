import { useState, useEffect } from 'react';
import { useStore } from '../hooks/useStore';
import './SettingsModal.css';

interface Props {
  onClose: () => void;
  connected: boolean;
  authenticated: boolean;
  authRequired: boolean;
}

interface ServerConfig {
  authRequired: boolean;
  ssrfAllowlist: string[];
  maxPayloadSize: number;
  idleTimeout: number;
}

export function SettingsModal({ onClose, connected, authenticated, authRequired }: Props) {
  const serverUrl = useStore((s) => s.serverUrl);
  const setServerUrl = useStore((s) => s.setServerUrl);
  const authToken = useStore((s) => s.authToken);
  const setAuthToken = useStore((s) => s.setAuthToken);

  const [localServerUrl, setLocalServerUrl] = useState(serverUrl);
  const [localAuthToken, setLocalAuthToken] = useState(authToken || '');
  const [serverConfig, setServerConfig] = useState<ServerConfig | null>(null);

  useEffect(() => {
    fetch(`${serverUrl}/api/config`)
      .then((res) => res.json())
      .then(setServerConfig)
      .catch((err) => console.error('Failed to fetch config:', err));
  }, [serverUrl]);

  const handleSave = () => {
    setServerUrl(localServerUrl);
    setAuthToken(localAuthToken || null);
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>⚙️ Settings</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>

        <div className="settings-content">
          <div className="settings-section">
            <h3>Connection</h3>
            <div className="status-row">
              <span className={`status-indicator ${connected ? 'connected' : 'disconnected'}`}></span>
              <span>{connected ? 'Connected' : 'Disconnected'}</span>
              {authRequired && (
                <span className={`auth-status ${authenticated ? 'auth-ok' : 'auth-fail'}`}>
                  {authenticated ? '✓ Authenticated' : '✗ Not authenticated'}
                </span>
              )}
            </div>
          </div>

          <div className="settings-section">
            <h3>Server URL</h3>
            <input
              type="text"
              value={localServerUrl}
              onChange={(e) => setLocalServerUrl(e.target.value)}
              placeholder="http://localhost:8080"
            />
            <p className="hint">WebSocket will connect to {localServerUrl.replace(/^http/, 'ws')}/ws</p>
          </div>

          <div className="settings-section">
            <h3>Authentication Token</h3>
            <input
              type="password"
              value={localAuthToken}
              onChange={(e) => setLocalAuthToken(e.target.value)}
              placeholder={authRequired ? 'Enter auth token' : 'No authentication required'}
            />
            {authRequired && !authenticated && (
              <p className="hint warning">Authentication is required to use this server</p>
            )}
          </div>

          {serverConfig && (
            <div className="settings-section">
              <h3>Server Configuration (Read-only)</h3>
              <div className="config-info">
                <div className="config-row">
                  <span className="label">Max Payload:</span>
                  <span className="value">{(serverConfig.maxPayloadSize / 1024 / 1024).toFixed(1)} MB</span>
                </div>
                <div className="config-row">
                  <span className="label">Idle Timeout:</span>
                  <span className="value">{serverConfig.idleTimeout / 1000}s</span>
                </div>
                <div className="config-row">
                  <span className="label">SSRF Allowlist:</span>
                  <span className="value">
                    {serverConfig.ssrfAllowlist.length === 0
                      ? 'Disabled (all hosts allowed)'
                      : serverConfig.ssrfAllowlist.join(', ')}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="settings-section warning-section">
            <h3>⚠️ Security Notice</h3>
            <p>
              This tool can connect to any TCP endpoint. Be careful when connecting to
              internal/private networks. The server may have SSRF restrictions configured.
            </p>
          </div>
        </div>

        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button onClick={handleSave} className="submit-btn">Save</button>
        </div>
      </div>
    </div>
  );
}
