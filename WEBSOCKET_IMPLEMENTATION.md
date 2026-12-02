# Implementación WebSocket - Guía de Uso

## Resumen de cambios

Este proyecto ha sido actualizado para usar **WebSocket** en lugar del antiguo sistema de comunicaciónn HTTP/Flask. Todos los componentes ahora se comunican en tiempo real con el servidor WebSocket, que actúa como intermediario con el ESP32.

## Estructura propuesta

```
App Móvil (Expo/React Native)
    ↓ WebSocket (ws://192.168.1.100:8765)
Servidor Backend Python
    ↓ Serial (COM3, /dev/tty.*, etc)
Microcontrolador ESP32
    ↓
Brazo Robótico
```

## Pasos para ejecutar

### 1. Backend (Servidor WebSocket)

```bash
cd backend
pip install -r requirements.txt
python app.py
```

El servidor escuchará en `0.0.0.0:8765`

### 2. Frontend (Aplicación móvil)

```bash
npm install  # Si aún no los tienes instalados
npm run dev  # Inicia Expo
```

### 3. Configurar dirección IP en la app

1. Abre la app en el emulador/dispositivo
2. Ve a la pestaña "Manual"
3. Toca el campo de dirección del servidor
4. Ingresa `ws://tu-ip-local:8765` (ej: `ws://192.168.1.100:8765`)
5. Presiona "Guardar"

## Componentes principales

### Frontend

#### `hooks/useWebSocket.ts`
Hook personalizado que gestiona la conexión WebSocket con reconexión automática, throttling y manejo de errores.

**Características:**
- Reconexión automática cada 3 segundos (configurable)
- Máximo 5 intentos de reconexión (configurable)
- Ping automático cada 30 segundos para mantener la conexión viva
- Logging detallado en consola
- Estado de conexión detallado (connecting, connected, disconnected)

**Uso básico:**
```typescript
const { isConnected, sendCommand, disconnect, reconnect } = useWebSocket(url, options);
```

**Uso completo:**
```typescript
const { 
  status,           // 'connecting' | 'connected' | 'disconnected'
  isConnected,      // boolean
  isConnecting,     // boolean
  errorMessage,     // string | null
  sendCommand,      // function
  send,             // alias de sendCommand
  connect,          // function(url?: string)
  disconnect,       // function
  reconnect         // function
} = useWebSocket(url, options);
```

#### `contexts/WebSocketContext.tsx`
Context de React que proporciona acceso al WebSocket en toda la aplicación.

**Propiedades disponibles:**
```typescript
const {
  isConnected,           // boolean
  isConnecting,          // boolean
  serverAddress,         // string
  setServerAddress,      // function(address: string)
  sendCommand,           // function(command: any)
  disconnect,            // function
  reconnect,             // function
  error                  // string | null
} = useWebSocketContext();
```

**Ejemplo de uso:**
```typescript
const { isConnected, sendCommand, serverAddress, setServerAddress } = useWebSocketContext();

// Cambiar servidor
setServerAddress('ws://192.168.1.100:8765');

// Enviar comando
sendCommand({
  cmd: 'move',
  joint: 0,
  angle: 45
});
```

#### `app/(tabs)/index.tsx` (Control Manual)
- Control individual de cada articulación (±1°, ±5°)
- Conexión/reconexión manual a través de dirección personalizada
- Botones de control: Iniciar, Pausar, Parar, Reset
- Parada de emergencia
- Usa el hook `useWebSocket` directamente sin parámetros iniciales

#### `app/(tabs)/joystick.tsx` (Control por Joysticks)
- Tres joysticks: Altura, Rotación Base, Eje X
- Throttling para no saturar el servidor (100ms)
- Retorno automático al centro
- Estados deshabilitados si no hay conexión
- Usa el context `useWebSocketContext()` para acceder a la conexión

### Backend

#### `backend/app.py`
Servidor WebSocket asincrónico que:
- Acepta conexiones de múltiples clientes
- Parsea comandos JSON
- Envía comandos al ESP32 por serial
- Retorna respuestas al cliente

**Comandos soportados:**
- `move`: Mover articulación específica
- `joystick`: Control de efector final
- `homing`: Calibración del sistema
- `preset`: Ejecutar posición guardada
- `stop`, `reset`, `emergency_stop`: Control general
- `ping`: Mantener conexión viva

#### `backend/serial_handler.py`
Módulo que gestiona la comunicación serial con el ESP32.

Clases disponibles:
- `ESP32`: Controlador serial del microcontrolador

## Flujo de comunicación

### Ejemplo: Mover articulación

```
App (usuario toca -5°)
    ↓
index.tsx: updateJointAngle()
    ↓
sendCommand({ cmd: 'move', joint: 0, angle: -5 })
    ↓ WebSocket
app.py: handle_client()
    ↓
ESP32.send(JSON)
    ↓ Serial
ESP32: procesa comando
    ↓
ESP32.read_all() → respuesta
    ↓ WebSocket
App: recibe respuesta
    ↓
UI actualiza estado
```

## Configuración recomendada

### Dirección del servidor

**Desarrollo local:**
```
ws://localhost:8765        # Si usas emulador
ws://192.168.1.100:8765   # Si usas dispositivo en la misma red
```

**Producción:**
Reemplaza con la IP pública/DNS de tu servidor

### Puertos

- WebSocket: **8765** (configurable en backend/app.py)
- Serial: Depende del puerto USB donde conectes el ESP32

## Troubleshooting

### "No conectado al servidor"

1. Verifica que el backend está corriendo: `python app.py`
2. Confirma la dirección IP correcta
3. Asegúrate que móvil y servidor están en la misma red
4. Presiona "Reconectar" en la app

### Los comandos no llegan al ESP32

1. Revisa que el puerto serial es correcto en `backend/app.py`
2. Verifica que el ESP32 está conectado por USB
3. Abre los logs del servidor para ver errores

### La aplicación se congela

1. Los joysticks están throttleds para evitar saturación
2. Si aún se congela, aumenta el intervalo de throttle en joystick.tsx

## El hook useWebSocket en detalle

### Tipos

```typescript
type WebSocketStatus = 'connected' | 'connecting' | 'disconnected';

interface UseWebSocketOptions {
  onMessage?: (data: any) => void;        // Callback cuando llega mensaje
  onError?: (error: string) => void;      // Callback en caso de error
  reconnectInterval?: number;              // MS entre reconexiones (default: 3000)
  maxReconnectAttempts?: number;           // Max intentos (default: 5)
}
```

### Retorno del hook

```typescript
const {
  status,              // WebSocketStatus: estado actual de la conexión
  isConnected,         // boolean: true si está conectado
  isConnecting,        // boolean: true si está en proceso de conexión
  errorMessage,        // string | null: último error ocurrido
  sendCommand,         // function(command: object) => boolean: enviar comando
  send,                // alias de sendCommand
  connect,             // function(url?: string): conectar manualmente
  disconnect,          // function: desconectar y limpiar
  reconnect,           // function: reintentar conexión desde cero
} = useWebSocket(url, options);
```

### Ejemplos de uso

**Con URL inicial:**
```typescript
const ws = useWebSocket('ws://192.168.1.100:8765');
```

**Con callbacks:**
```typescript
const ws = useWebSocket('ws://server:8765', {
  onMessage: (data) => console.log('Recibido:', data),
  onError: (error) => console.error('Error:', error),
  reconnectInterval: 5000,
  maxReconnectAttempts: 10
});
```

**Sin parámetros iniciales (usar después con connect):**
```typescript
const ws = useWebSocket();
// Luego conectar cuando sea necesario
ws.connect('ws://192.168.1.100:8765');
```

## Rendimiento

- **Móvil a Servidor:** ~50-100ms típicamente
- **Servidor a ESP32:** ~100-200ms (serial)
- **Total round-trip:** ~150-300ms
- **Throttle de joysticks:** 100ms (máximo 10 comandos/segundo)

## Seguridad (Futuro)

Actualmente no hay autenticación/encriptación. Para producción, considera:
- WSS (WebSocket Secure) con SSL/TLS
- Tokens de autenticación
- Rate limiting
- Validación de comandos

## Archivos modificados/creados

### Nuevos ficheros
- `hooks/useWebSocket.ts` - Hook WebSocket
- `contexts/WebSocketContext.tsx` - Context provider
- `backend/README.md` - Documentación backend
- `backend/requirements.txt` - Dependencias Python

### Archivos modificados
- `app/_layout.tsx` - Agregado WebSocketProvider
- `app/(tabs)/index.tsx` - Integración WebSocket
- `app/(tabs)/joystick.tsx` - Integración WebSocket
- `app/(tabs)/_layout.tsx` - Sin cambios significativos
- `package.json` - Verificadas dependencias

### Archivos eliminados
- `backend/app.py` (antiguo Flask) ✗ REEMPLAZADO con WebSocket

## Próximos pasos recomendados

1. Implementar conexión del ESP32 al servidor WebSocket
2. Agregar persistencia de presets en base de datos
3. Implementar interfaz de calibración visual
4. Agregar histórico de comandos
5. Implementar seguridad (autenticación, encriptación)
6. Dashboard de monitoreo en tiempo real
7. Estadísticas de uso y rendimiento

---

**Versión:** 1.0.0 WebSocket  
**Última actualización:** 27 de junio de 2026
