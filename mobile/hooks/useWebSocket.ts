import { useEffect, useRef, useState, useCallback } from 'react';

interface WebSocketMessage {
  cmd?: string;
  [key: string]: any;
}

interface UseWebSocketOptions {
  onMessage?: (data: any) => void;
  onError?: (error: string) => void;
  reconnectInterval?: number;
  maxReconnectAttempts?: number;
}

export type WebSocketStatus = 'connected' | 'connecting' | 'disconnected';

export function useWebSocket(
  url?: string,
  options: UseWebSocketOptions = {}
) {
  const {
    onMessage,
    onError,
    reconnectInterval = 3000,
    maxReconnectAttempts = 5,
  } = options;

  const ws = useRef<WebSocket | null>(null);
  const pingInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttempts = useRef(0);
  const statusRef = useRef<WebSocketStatus>('disconnected');
  const currentUrlRef = useRef<string | undefined>(url);
  const shouldReconnectRef = useRef(false);
  const connectionGenerationRef = useRef(0);
  const mountedRef = useRef(true);
  const onMessageRef = useRef(onMessage);
  const onErrorRef = useRef(onError);
  const reconnectIntervalRef = useRef(reconnectInterval);
  const maxReconnectAttemptsRef = useRef(maxReconnectAttempts);
  const openSocketRef = useRef<(targetUrl: string, force?: boolean) => void>(() => { });

  onMessageRef.current = onMessage;
  onErrorRef.current = onError;
  reconnectIntervalRef.current = reconnectInterval;
  maxReconnectAttemptsRef.current = maxReconnectAttempts;

  const [currentUrl, setCurrentUrl] = useState<string | undefined>(url);
  const [status, setStatus] = useState<WebSocketStatus>('disconnected');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastMessage, setLastMessage] = useState<any>(null);
  const [lastMessageSequence, setLastMessageSequence] = useState(0);

  const updateStatus = useCallback((nextStatus: WebSocketStatus) => {
    statusRef.current = nextStatus;
    if (mountedRef.current) {
      setStatus(nextStatus);
    }
  }, []);

  const clearPing = useCallback(() => {
    if (pingInterval.current) {
      clearInterval(pingInterval.current);
      pingInterval.current = null;
    }
  }, []);

  const clearReconnect = useCallback(() => {
    if (reconnectTimeout.current) {
      clearTimeout(reconnectTimeout.current);
      reconnectTimeout.current = null;
    }
  }, []);

  const cleanupConnection = useCallback(() => {
    // Invalida eventos y temporizadores pertenecientes a cualquier socket anterior.
    connectionGenerationRef.current += 1;
    clearPing();
    clearReconnect();

    if (ws.current) {
      const socketToClose = ws.current;
      ws.current = null;
      socketToClose.onopen = null;
      socketToClose.onmessage = null;
      socketToClose.onerror = null;
      socketToClose.onclose = null;
      socketToClose.close();
    }
  }, [clearPing, clearReconnect]);

  const openSocket = useCallback((targetUrl: string, force = false) => {
    if (!targetUrl) {
      const message = 'URL de WebSocket no especificada';
      setErrorMessage(message);
      onErrorRef.current?.(message);
      return;
    }

    if (!force && ws.current) {
      const readyState = ws.current.readyState;
      if (readyState === WebSocket.OPEN || readyState === WebSocket.CONNECTING) {
        return;
      }
      cleanupConnection();
    }

    if (force) {
      cleanupConnection();
      reconnectAttempts.current = 0;
    }

    currentUrlRef.current = targetUrl;
    setCurrentUrl(targetUrl);
    updateStatus('connecting');
    setErrorMessage(null);
    clearPing();
    clearReconnect();

    const connectionGeneration = ++connectionGenerationRef.current;

    const scheduleReconnect = () => {
      if (
        !shouldReconnectRef.current ||
        connectionGenerationRef.current !== connectionGeneration
      ) {
        return;
      }

      if (reconnectAttempts.current < maxReconnectAttemptsRef.current) {
        reconnectAttempts.current += 1;
        console.log(
          `[WebSocket] Reintentando en ${reconnectIntervalRef.current}ms (intento ${reconnectAttempts.current}/${maxReconnectAttemptsRef.current})`
        );

        clearReconnect();
        reconnectTimeout.current = setTimeout(() => {
          reconnectTimeout.current = null;

          if (
            shouldReconnectRef.current &&
            connectionGenerationRef.current === connectionGeneration &&
            ws.current === null
          ) {
            openSocketRef.current(targetUrl);
          }
        }, reconnectIntervalRef.current);
      } else {
        const message = 'No se pudo conectar después de varios intentos';
        console.error('[WebSocket]', message);
        setErrorMessage(message);
        onErrorRef.current?.(message);
      }
    };

    try {
      console.log(`[WebSocket] Conectando a ${targetUrl}...`);
      const socket = new WebSocket(targetUrl);
      ws.current = socket;

      socket.onopen = () => {
        // Solo la instancia activa puede modificar el estado y crear el ping.
        if (ws.current !== socket) return;

        console.log('[WebSocket] Conectado exitosamente');
        updateStatus('connected');
        reconnectAttempts.current = 0;

        clearPing();
        pingInterval.current = setInterval(() => {
          if (
            ws.current === socket &&
            socket.readyState === WebSocket.OPEN
          ) {
            socket.send(JSON.stringify({ cmd: 'ping' }));
          } else {
            clearPing();
          }
        }, 30000);
      };

      socket.onmessage = (event) => {
        if (ws.current !== socket) return;

        try {
          const data = JSON.parse(event.data);
          console.log('[WebSocket] Mensaje recibido:', data);
          if (mountedRef.current) {
            setLastMessage(data);
            setLastMessageSequence(sequence => sequence + 1);
          }
          onMessageRef.current?.(data);
        } catch (error) {
          console.error('[WebSocket] Error parseando mensaje:', error);
        }
      };

      socket.onerror = (event) => {
        if (ws.current !== socket) return;

        console.error('[WebSocket] Error:', event);
        updateStatus('disconnected');
        setErrorMessage('Error en conexión WebSocket');
        onErrorRef.current?.('Error en conexión WebSocket');
      };

      socket.onclose = () => {
        if (ws.current !== socket) return;

        console.log('[WebSocket] Conexión cerrada');
        ws.current = null;
        clearPing();
        clearReconnect();
        updateStatus('disconnected');
        scheduleReconnect();
      };
    } catch (error) {
      console.error('[WebSocket] Error creando WebSocket:', error);
      ws.current = null;
      clearPing();
      clearReconnect();
      updateStatus('disconnected');
      setErrorMessage('Error crear WebSocket');
      onErrorRef.current?.('Error crear WebSocket');
      scheduleReconnect();
    }
  }, [clearPing, clearReconnect, cleanupConnection, updateStatus]);

  openSocketRef.current = openSocket;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      shouldReconnectRef.current = false;
      cleanupConnection();
    };
  }, [cleanupConnection]);

  useEffect(() => {
    // Una dirección recibida por props no inicia por sí sola una conexión.
    // Solo connect(), llamado desde una acción manual, puede hacerlo.
    if (!url) {
      shouldReconnectRef.current = false;
      currentUrlRef.current = undefined;
      setCurrentUrl(undefined);
    }
  }, [url]);

  const connect = useCallback((overrideUrl?: string, force = true) => {
    const targetUrl = overrideUrl ?? currentUrlRef.current;
    if (targetUrl) {
      shouldReconnectRef.current = true;
      reconnectAttempts.current = 0;
      openSocketRef.current(targetUrl, force);
    } else {
      const message = 'URL de WebSocket no especificada';
      setErrorMessage(message);
      onErrorRef.current?.(message);
    }
  }, []);

  const sendCommand = useCallback((command: WebSocketMessage) => {
    if (
      statusRef.current === 'connected' &&
      ws.current?.readyState === WebSocket.OPEN
    ) {
      try {
        const message = JSON.stringify(command);
        console.log('[WebSocket] Enviando:', command);
        ws.current.send(message);
        return true;
      } catch (error) {
        console.error('[WebSocket] Error enviando comando:', error);
        return false;
      }
    }

    console.warn('[WebSocket] No conectado. No se puede enviar comando.');
    return false;
  }, []);

  const disconnect = useCallback(() => {
    shouldReconnectRef.current = false;
    reconnectAttempts.current = 0;
    cleanupConnection();
    updateStatus('disconnected');
  }, [cleanupConnection, updateStatus]);

  const reconnect = useCallback(() => {
    reconnectAttempts.current = 0;
    shouldReconnectRef.current = true;
    const targetUrl = currentUrlRef.current;
    if (targetUrl) {
      openSocketRef.current(targetUrl, true);
    } else {
      const message = 'URL de WebSocket no especificada';
      setErrorMessage(message);
      onErrorRef.current?.(message);
    }
  }, []);

  return {
    status,
    errorMessage,
    lastMessage,
    lastMessageSequence,
    isConnected: status === 'connected',
    isConnecting: status === 'connecting',
    connect,
    disconnect,
    reconnect,
    sendCommand,
    send: sendCommand,
  };
}
