import { useEffect, useRef, useCallback, useState } from 'react';
import type { WSMessage, WSMessageType } from '../types';

type MessageHandler = (message: WSMessage) => void;

export function useWebSocket(serverUrl: string, authToken: string | null) {
  const wsRef = useRef<WebSocket | null>(null);
  const handlersRef = useRef<Map<WSMessageType, Set<MessageHandler>>>(new Map());
  const pendingRequestsRef = useRef<Map<string, (msg: WSMessage) => void>>(new Map());
  const reconnectTimeoutRef = useRef<number | null>(null);
  
  const [connected, setConnected] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;
    
    const wsUrl = serverUrl.replace(/^http/, 'ws') + '/ws';
    console.log('[WS] Connecting to', wsUrl);
    
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;
    
    ws.onopen = () => {
      console.log('[WS] Connected');
      setConnected(true);
    };
    
    ws.onmessage = (event) => {
      try {
        const message: WSMessage = JSON.parse(event.data);
        
        // Handle auth result
        if (message.type === 'auth.result') {
          setAuthRequired(message.payload?.required ?? false);
          setAuthenticated(message.payload?.authenticated ?? false);
          
          // If auth required and we have a token, authenticate
          if (message.payload?.required && !message.payload?.authenticated && authToken) {
            ws.send(JSON.stringify({ type: 'auth', payload: { token: authToken } }));
          }
        }
        
        // Handle pending request
        if (message.requestId && pendingRequestsRef.current.has(message.requestId)) {
          const handler = pendingRequestsRef.current.get(message.requestId)!;
          pendingRequestsRef.current.delete(message.requestId);
          handler(message);
        }
        
        // Notify handlers
        const handlers = handlersRef.current.get(message.type);
        if (handlers) {
          handlers.forEach(handler => handler(message));
        }
      } catch (err) {
        console.error('[WS] Failed to parse message:', err);
      }
    };
    
    ws.onclose = () => {
      console.log('[WS] Disconnected');
      setConnected(false);
      setAuthenticated(false);
      
      // Reconnect after 2 seconds
      reconnectTimeoutRef.current = window.setTimeout(() => {
        connect();
      }, 2000);
    };
    
    ws.onerror = (err) => {
      console.error('[WS] Error:', err);
    };
  }, [serverUrl, authToken]);
  
  const disconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    wsRef.current?.close();
  }, []);
  
  const send = useCallback((message: Omit<WSMessage, 'requestId'>): Promise<WSMessage> => {
    return new Promise((resolve, reject) => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        reject(new Error('WebSocket not connected'));
        return;
      }
      
      const requestId = Math.random().toString(36).substring(2, 15);
      const fullMessage: WSMessage = { ...message, requestId };
      
      pendingRequestsRef.current.set(requestId, resolve);
      
      // Timeout after 30 seconds
      setTimeout(() => {
        if (pendingRequestsRef.current.has(requestId)) {
          pendingRequestsRef.current.delete(requestId);
          reject(new Error('Request timeout'));
        }
      }, 30000);
      
      wsRef.current.send(JSON.stringify(fullMessage));
    });
  }, []);
  
  const subscribe = useCallback((type: WSMessageType, handler: MessageHandler) => {
    if (!handlersRef.current.has(type)) {
      handlersRef.current.set(type, new Set());
    }
    handlersRef.current.get(type)!.add(handler);
    
    return () => {
      handlersRef.current.get(type)?.delete(handler);
    };
  }, []);
  
  useEffect(() => {
    connect();
    return () => disconnect();
  }, [connect, disconnect]);
  
  // Re-authenticate when token changes
  useEffect(() => {
    if (connected && authRequired && authToken && !authenticated) {
      wsRef.current?.send(JSON.stringify({ type: 'auth', payload: { token: authToken } }));
    }
  }, [connected, authRequired, authToken, authenticated]);
  
  return {
    connected,
    authenticated,
    authRequired,
    send,
    subscribe,
    reconnect: connect,
  };
}
