import { useState } from 'react';
import type { Framing, Encoding } from '../types';
import './CreateSessionModal.css';

interface Props {
  type: 'client' | 'server';
  onClose: () => void;
  onCreate: (params: any) => Promise<void>;
}

export function CreateSessionModal({ type, onClose, onCreate }: Props) {
  const [host, setHost] = useState('');
  const [port, setPort] = useState('');
  const [framing, setFraming] = useState<Framing>('raw');
  const [encoding, setEncoding] = useState<Encoding>('text');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (type === 'client') {
        if (!host || !port) {
          throw new Error('Host and port are required');
        }
        await onCreate({
          host,
          port: parseInt(port, 10),
          framing,
          encoding,
        });
      } else {
        if (!port) {
          throw new Error('Port is required');
        }
        await onCreate({
          port: parseInt(port, 10),
          framing,
          encoding,
        });
      }
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create session');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{type === 'client' ? '🔌 New Client Connection' : '📡 New Server Listener'}</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleSubmit}>
          {type === 'client' && (
            <div className="form-group">
              <label>Remote Host</label>
              <input
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="e.g., 127.0.0.1 or example.com"
                autoFocus
              />
            </div>
          )}

          <div className="form-group">
            <label>{type === 'client' ? 'Remote Port' : 'Listen Port'}</label>
            <input
              type="number"
              value={port}
              onChange={(e) => setPort(e.target.value)}
              placeholder={type === 'client' ? 'e.g., 9000' : 'e.g., 9001'}
              min="1"
              max="65535"
              autoFocus={type === 'server'}
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Framing</label>
              <select value={framing} onChange={(e) => setFraming(e.target.value as Framing)}>
                <option value="raw">Raw (no framing)</option>
                <option value="newline">Newline delimiter</option>
              </select>
            </div>

            <div className="form-group">
              <label>Default Encoding</label>
              <select value={encoding} onChange={(e) => setEncoding(e.target.value as Encoding)}>
                <option value="text">Text (UTF-8)</option>
                <option value="hex">Hex</option>
              </select>
            </div>
          </div>

          {error && <div className="error-message">{error}</div>}

          <div className="modal-footer">
            <button type="button" onClick={onClose} className="cancel-btn" disabled={loading}>
              Cancel
            </button>
            <button type="submit" className="submit-btn" disabled={loading}>
              {loading ? 'Creating...' : type === 'client' ? 'Connect' : 'Start Listening'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
