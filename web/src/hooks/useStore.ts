import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Session, ServerConnection, LogEntry, Encoding, Framing } from '../types';

interface AppState {
  // Auth
  authToken: string | null;
  setAuthToken: (token: string | null) => void;
  
  // Server URL
  serverUrl: string;
  setServerUrl: (url: string) => void;
  
  // Sessions
  sessions: Session[];
  setSessions: (sessions: Session[]) => void;
  addSession: (session: Session) => void;
  updateSessionStatus: (sessionId: string, status: Session['status'], error?: string) => void;
  removeSession: (sessionId: string) => void;
  
  // Server Connections
  serverConnections: Map<string, ServerConnection[]>;
  addServerConnection: (conn: ServerConnection) => void;
  removeServerConnection: (connId: string) => void;
  setServerConnections: (sessionId: string, conns: ServerConnection[]) => void;
  
  // Selected
  selectedSessionId: string | null;
  selectedConnId: string | null;
  setSelectedSession: (sessionId: string | null, connId?: string | null) => void;
  
  // Logs
  logs: LogEntry[];
  addLog: (log: LogEntry) => void;
  setLogs: (logs: LogEntry[]) => void;
  clearLogs: () => void;
  
  // UI State
  directionFilter: 'all' | 'tx' | 'rx';
  setDirectionFilter: (filter: 'all' | 'tx' | 'rx') => void;
  searchKeyword: string;
  setSearchKeyword: (keyword: string) => void;
  autoScroll: boolean;
  setAutoScroll: (autoScroll: boolean) => void;
  displayEncoding: Encoding;
  setDisplayEncoding: (encoding: Encoding) => void;
  
  // Send panel defaults
  sendEncoding: Encoding;
  setSendEncoding: (encoding: Encoding) => void;
  sendFraming: Framing;
  setSendFraming: (framing: Framing) => void;
}

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      // Auth
      authToken: null,
      setAuthToken: (token) => set({ authToken: token }),
      
      // Server URL - default to same origin
      serverUrl: typeof window !== 'undefined' ? window.location.origin : 'http://localhost:8080',
      setServerUrl: (url) => set({ serverUrl: url }),
      
      // Sessions
      sessions: [],
      setSessions: (sessions) => set({ sessions }),
      addSession: (session) => set((state) => ({ 
        sessions: [session, ...state.sessions.filter(s => s.id !== session.id)] 
      })),
      updateSessionStatus: (sessionId, status, error) => set((state) => ({
        sessions: state.sessions.map(s => 
          s.id === sessionId ? { ...s, status, error } : s
        )
      })),
      removeSession: (sessionId) => set((state) => ({
        sessions: state.sessions.filter(s => s.id !== sessionId),
        selectedSessionId: state.selectedSessionId === sessionId ? null : state.selectedSessionId,
        selectedConnId: state.selectedSessionId === sessionId ? null : state.selectedConnId,
      })),
      
      // Server Connections
      serverConnections: new Map(),
      addServerConnection: (conn) => set((state) => {
        const newMap = new Map(state.serverConnections);
        const existing = newMap.get(conn.sessionId) || [];
        newMap.set(conn.sessionId, [conn, ...existing.filter(c => c.id !== conn.id)]);
        return { serverConnections: newMap };
      }),
      removeServerConnection: (connId) => set((state) => {
        const newMap = new Map(state.serverConnections);
        for (const [sessionId, conns] of newMap) {
          const filtered = conns.map(c => 
            c.id === connId ? { ...c, status: 'disconnected' as const } : c
          );
          newMap.set(sessionId, filtered);
        }
        return { serverConnections: newMap };
      }),
      setServerConnections: (sessionId, conns) => set((state) => {
        const newMap = new Map(state.serverConnections);
        newMap.set(sessionId, conns);
        return { serverConnections: newMap };
      }),
      
      // Selected
      selectedSessionId: null,
      selectedConnId: null,
      setSelectedSession: (sessionId, connId = null) => set({ 
        selectedSessionId: sessionId, 
        selectedConnId: connId,
        logs: [] // Clear logs when changing session
      }),
      
      // Logs
      logs: [],
      addLog: (log) => set((state) => ({
        logs: [...state.logs, log].slice(-1000) // Keep last 1000 logs
      })),
      setLogs: (logs) => set({ logs }),
      clearLogs: () => set({ logs: [] }),
      
      // UI State
      directionFilter: 'all',
      setDirectionFilter: (filter) => set({ directionFilter: filter }),
      searchKeyword: '',
      setSearchKeyword: (keyword) => set({ searchKeyword: keyword }),
      autoScroll: true,
      setAutoScroll: (autoScroll) => set({ autoScroll }),
      displayEncoding: 'text',
      setDisplayEncoding: (encoding) => set({ displayEncoding: encoding }),
      
      // Send panel
      sendEncoding: 'text',
      setSendEncoding: (encoding) => set({ sendEncoding: encoding }),
      sendFraming: 'raw',
      setSendFraming: (framing) => set({ sendFraming: framing }),
    }),
    {
      name: 'tcp-relay-storage',
      partialize: (state) => ({
        authToken: state.authToken,
        serverUrl: state.serverUrl,
        autoScroll: state.autoScroll,
        displayEncoding: state.displayEncoding,
        sendEncoding: state.sendEncoding,
        sendFraming: state.sendFraming,
      }),
    }
  )
);
