import { useEffect, useRef, useMemo } from 'react';
import { useStore } from '../hooks/useStore';
import type { LogEntry } from '../types';
import './LogViewer.css';

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }) + '.' + d.getMilliseconds().toString().padStart(3, '0');
}

function base64ToHex(base64: string): string {
  const binary = atob(base64);
  const hex: string[] = [];
  for (let i = 0; i < binary.length; i++) {
    hex.push(binary.charCodeAt(i).toString(16).padStart(2, '0').toUpperCase());
  }
  return hex.join(' ');
}

function base64ToText(base64: string): string {
  try {
    return atob(base64);
  } catch {
    return '[Invalid Base64]';
  }
}

export function LogViewer() {
  const logs = useStore((s) => s.logs);
  const directionFilter = useStore((s) => s.directionFilter);
  const setDirectionFilter = useStore((s) => s.setDirectionFilter);
  const searchKeyword = useStore((s) => s.searchKeyword);
  const setSearchKeyword = useStore((s) => s.setSearchKeyword);
  const autoScroll = useStore((s) => s.autoScroll);
  const setAutoScroll = useStore((s) => s.setAutoScroll);
  const displayEncoding = useStore((s) => s.displayEncoding);
  const setDisplayEncoding = useStore((s) => s.setDisplayEncoding);
  const selectedSessionId = useStore((s) => s.selectedSessionId);
  const selectedConnId = useStore((s) => s.selectedConnId);

  const containerRef = useRef<HTMLDivElement>(null);

  const filteredLogs = useMemo(() => {
    let result = logs;

    // Filter by session/connection
    if (selectedSessionId) {
      result = result.filter((log) => log.sessionId === selectedSessionId);
      if (selectedConnId) {
        result = result.filter((log) => log.connId === selectedConnId);
      }
    }

    // Filter by direction
    if (directionFilter !== 'all') {
      result = result.filter((log) => log.direction === directionFilter);
    }

    // Filter by keyword
    if (searchKeyword) {
      const keyword = searchKeyword.toLowerCase();
      result = result.filter((log) => {
        const text = log.payloadText?.toLowerCase() || '';
        const hex = base64ToHex(log.payloadRaw).toLowerCase();
        return text.includes(keyword) || hex.includes(keyword);
      });
    }

    return result;
  }, [logs, directionFilter, searchKeyword, selectedSessionId, selectedConnId]);

  // Auto-scroll
  useEffect(() => {
    if (autoScroll && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [filteredLogs, autoScroll]);

  const copyToClipboard = (log: LogEntry) => {
    const content = displayEncoding === 'hex'
      ? base64ToHex(log.payloadRaw)
      : base64ToText(log.payloadRaw);
    navigator.clipboard.writeText(content);
  };

  return (
    <div className="log-viewer">
      <div className="log-viewer-toolbar">
        <div className="filter-group">
          <button
            className={directionFilter === 'all' ? 'active' : ''}
            onClick={() => setDirectionFilter('all')}
          >
            All
          </button>
          <button
            className={directionFilter === 'tx' ? 'active' : ''}
            onClick={() => setDirectionFilter('tx')}
          >
            TX
          </button>
          <button
            className={directionFilter === 'rx' ? 'active' : ''}
            onClick={() => setDirectionFilter('rx')}
          >
            RX
          </button>
        </div>

        <input
          type="text"
          placeholder="Search..."
          value={searchKeyword}
          onChange={(e) => setSearchKeyword(e.target.value)}
          className="search-input"
        />

        <div className="encoding-group">
          <button
            className={displayEncoding === 'text' ? 'active' : ''}
            onClick={() => setDisplayEncoding('text')}
          >
            Text
          </button>
          <button
            className={displayEncoding === 'hex' ? 'active' : ''}
            onClick={() => setDisplayEncoding('hex')}
          >
            Hex
          </button>
        </div>

        <label className="auto-scroll-toggle">
          <input
            type="checkbox"
            checked={autoScroll}
            onChange={(e) => setAutoScroll(e.target.checked)}
          />
          Auto-scroll
        </label>
      </div>

      <div className="log-viewer-content" ref={containerRef}>
        {filteredLogs.length === 0 ? (
          <div className="empty-logs">
            {selectedSessionId ? 'No logs yet. Send or receive data to see logs here.' : 'Select a session to view logs.'}
          </div>
        ) : (
          filteredLogs.map((log) => (
            <div key={log.id} className={`log-entry ${log.direction}`}>
              <div className="log-meta">
                <span className={`direction-badge ${log.direction}`}>
                  {log.direction.toUpperCase()}
                </span>
                <span className="timestamp">{formatTimestamp(log.timestamp)}</span>
                <span className="byte-length">{log.byteLength}B</span>
                {log.connId && (
                  <span className="conn-id" title={log.connId}>
                    {log.connId.substring(0, 8)}
                  </span>
                )}
                <button className="copy-btn" onClick={() => copyToClipboard(log)} title="Copy">
                  📋
                </button>
              </div>
              <pre className="log-payload">
                {displayEncoding === 'hex'
                  ? base64ToHex(log.payloadRaw)
                  : base64ToText(log.payloadRaw)}
              </pre>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
