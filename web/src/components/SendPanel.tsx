import { useState, useCallback } from 'react';
import { useStore } from '../hooks/useStore';
import './SendPanel.css';

interface Props {
  onSend: (data: string, encoding: 'text' | 'hex') => Promise<void>;
  disabled?: boolean;
}

type LineEnding = 'none' | 'lf' | 'crlf';

export function SendPanel({ onSend, disabled }: Props) {
  const [payload, setPayload] = useState('');
  const [sending, setSending] = useState(false);
  const [lineEnding, setLineEnding] = useState<LineEnding>('none');
  const sendEncoding = useStore((s) => s.sendEncoding);
  const setSendEncoding = useStore((s) => s.setSendEncoding);
  const selectedSessionId = useStore((s) => s.selectedSessionId);

  const handleSend = useCallback(async () => {
    if (!payload.trim() || sending || disabled) return;
    
    let dataToSend = payload;
    
    // Append line ending if selected (only for text mode)
    if (sendEncoding === 'text' && lineEnding !== 'none') {
      const suffix = lineEnding === 'crlf' ? '\r\n' : '\n';
      dataToSend = payload + suffix;
    }
    
    setSending(true);
    try {
      await onSend(dataToSend, sendEncoding);
      setPayload('');
    } catch (err) {
      console.error('Send failed:', err);
    } finally {
      setSending(false);
    }
  }, [payload, sendEncoding, lineEnding, sending, disabled, onSend]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleSend();
    }
  };

  // Calculate byte length including potential line ending
  let effectivePayload = payload;
  if (sendEncoding === 'text' && lineEnding !== 'none') {
    effectivePayload = payload + (lineEnding === 'crlf' ? '\r\n' : '\n');
  }
  
  const byteLength = sendEncoding === 'hex'
    ? Math.floor(payload.replace(/\s/g, '').length / 2)
    : new TextEncoder().encode(effectivePayload).length;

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
        
        {sendEncoding === 'text' && (
          <div className="line-ending-toggle">
            <span className="line-ending-label">Line ending:</span>
            <select 
              value={lineEnding} 
              onChange={(e) => setLineEnding(e.target.value as LineEnding)}
            >
              <option value="none">None</option>
              <option value="lf">LF (\n)</option>
              <option value="crlf">CRLF (\r\n)</option>
            </select>
          </div>
        )}
        
        <span className="byte-count">
          {byteLength.toLocaleString()} bytes
          {lineEnding !== 'none' && sendEncoding === 'text' && (
            <span className="line-ending-indicator"> +{lineEnding === 'crlf' ? '\\r\\n' : '\\n'}</span>
          )}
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
