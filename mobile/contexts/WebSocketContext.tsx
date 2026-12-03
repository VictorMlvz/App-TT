import React, { createContext, useContext, useState } from 'react';
import { useWebSocket } from '@/hooks/useWebSocket';

interface WebSocketContextType {
  isConnected: boolean;
  isConnecting: boolean;
  serverAddress: string;
  setServerAddress: (address: string) => void;
  connect: (address?: string) => void;
  sendCommand: (command: any) => boolean;
  disconnect: () => void;
  reconnect: () => void;
  error: string | null;
  lastMessage: any;
  lastMessageSequence: number;
}

const WebSocketContext = createContext<WebSocketContextType | undefined>(undefined);

interface WebSocketProviderProps {
  children: React.ReactNode;
  defaultAddress?: string;
}

export function WebSocketProvider({
  children,
  defaultAddress = '',
}: WebSocketProviderProps) {
  const [serverAddress, setServerAddress] = useState(defaultAddress);
  const [error, setError] = useState<string | null>(null);

  const ws = useWebSocket(serverAddress, {
    onError: (err) => {
      console.error('[WebSocketProvider] Error:', err);
      setError(err);
    },
    onMessage: (data) => {
      console.log('[WebSocketProvider] Mensaje:', data);
    },
  });

  return (
    <WebSocketContext.Provider
      value={{
        isConnected: ws.isConnected,
        isConnecting: ws.isConnecting,
        serverAddress,
        setServerAddress,
        connect: ws.connect,
        sendCommand: ws.sendCommand,
        disconnect: ws.disconnect,
        reconnect: ws.reconnect,
        error,
        lastMessage: ws.lastMessage,
        lastMessageSequence: ws.lastMessageSequence,
      }}
    >
      {children}
    </WebSocketContext.Provider>
  );
}

export function useWebSocketContext() {
  const context = useContext(WebSocketContext);
  if (!context) {
    throw new Error(
      'useWebSocketContext debe ser usado dentro de WebSocketProvider'
    );
  }
  return context;
}
