import { useState, useCallback } from 'react';
import { useStore } from '../hooks/useStore';
import './SendPanel.css';

interface Props {
  onSend: (data: string, encoding: 'text' | 'hex') => Promise<void>;
  disabled?: boolean;
}

export function SendPanel({ onSend, disabled }: Props) {
  const [payload, setPayload] = useState('');
  const [sending, setSending] = useState(false);
  const sendEncoding = useStore((s) => s.sendEncoding);
  const setSendEncoding = useStore((s) => s.setSendEncoding);
  const selectedSessionId = useStore((s) => s.selectedSessionId);

  const handleSend = useCallback(async () => {
    if (!payload.trim() || sending || disabled) return;
    
    setSending(true);
    try {
      await onSend(payload, sendEncoding);
      setPayload('');
    } catch (err) {
      console.error('Send failed:', err);
    } finally {
      setSending(false);
    }
  }, [payload, sendEncoding, sending, disabled, onSend]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleSend();
    }
  };

  const byteLength = sendEncoding === 'hex'
    ? Math.floor(payload.replace(/\s/g, '').length / 2)
    : new TextEncoder().encode(payload).length;

  const isValidHex = sendEncoding !== 'hex' || /^[0-9a-fA-F\s]*$/.test(payload);
  const isOverLimit = byteLength > 1048576; // 1MB

  return (
    <div className="send-panel">
      <div className="send-panel-header">
        <div className="encoding-toggle">
          <button
            className={sendEncoding === 'text' ? 'active' : ''}
            onClick={() => setSendEncoding('text')}
          >
            Text
          </button>
          <button
            className={sendEncoding === 'hex' ? 'active' : ''}
            onClick={() => setSendEncoding('hex')}
          >
            Hex
          </button>
        </div>
        <span className="byte-count">
          {byteLength.toLocaleString()} bytes
          {isOverLimit && <span className="warning"> (exceeds 1MB limit!)</span>}
        </span>
        {!isValidHex && <span className="warning">Invalid hex format</span>}
      </div>
      
      <textarea
        value={payload}
        onChange={(e) => setPayload(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={sendEncoding === 'hex' ? 'Enter hex data (e.g., 48 65 6C 6C 6F)' : 'Enter message...'}
        disabled={disabled || !selectedSessionId}
        className={!isValidHex ? 'invalid' : ''}
      />
      
      <div className="send-panel-footer">
        <span className="hint">Ctrl+Enter to send</span>
        <button
          onClick={handleSend}
          disabled={disabled || sending || !selectedSessionId || !payload.trim() || !isValidHex || isOverLimit}
          className="send-btn"
        >
          {sending ? 'Sending...' : 'Send'}
        </button>
      </div>
    </div>
  );
}
