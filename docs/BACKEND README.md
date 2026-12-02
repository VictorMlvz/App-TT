# Backend WebSocket para Control de Brazo Robótico

## Descripción

Servidor WebSocket desarrollado en Python que actúa como intermediario entre la aplicación móvil Expo/React Native y el ESP32. El backend admite dos métodos de transporte:

- **Serial USB**: comunicación directa con el ESP32 mediante PySerial.
- **WebSocket**: conexión desde el servidor Python a un ESP32 que expone un servidor WebSocket.

## Requisitos

- Python 3.8 o superior
- pip
- ESP32 conectado por USB o disponible mediante WebSocket
- Red local compartida por el servidor y la aplicación móvil

## Instalación

Desde el directorio `backend`:

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

Dependencias principales:

- `websockets==12.0`
- `pyserial==3.5`

En Windows, activa el entorno con:

```powershell
.venv\Scripts\activate
```

## Configuración

La configuración se realiza mediante variables de entorno.

### Servidor WebSocket del backend

| Variable | Valor predeterminado | Descripción |
|---|---:|---|
| `HOST` | `0.0.0.0` | Dirección en la que escucha el servidor |
| `PORT` | `8765` | Puerto del servidor WebSocket |

### Transporte serial

Es el modo predeterminado cuando `ESP32_WS_URI` no está definida:

| Variable | Valor predeterminado | Descripción |
|---|---:|---|
| `ESP32_SERIAL_PORT` | `/dev/tty.usbserial-10` | Puerto serial del ESP32 |

Ejemplo en macOS/Linux:

```bash
export ESP32_SERIAL_PORT="/dev/tty.usbmodem1101"
python app.py
```

Ejemplo en Windows:

```powershell
$env:ESP32_SERIAL_PORT="COM3"
python app.py
```

Para listar los puertos disponibles:

```bash
ls /dev/tty.*
```

El ESP32 debe aparecer normalmente como un puerto `usbserial`, `usbmodem` o `ttyACM`. En Windows, puede aparecer como `COM<n>` en el Administrador de dispositivos.

### Transporte WebSocket

Para conectar el backend a un ESP32 que expone su propio WebSocket:

```bash
export ESP32_WS_URI="ws://192.168.1.50:81"
python app.py
```

En Windows:

```powershell
$env:ESP32_WS_URI="ws://192.168.1.50:81"
python app.py
```

Si `ESP32_WS_URI` está definida, se usa el modo WebSocket. En caso contrario, se usa el modo serial.

## Uso

Desde el directorio `backend`:

```bash
python app.py
```

Salida habitual:

```text
[*] Iniciando servidor WebSocket en 0.0.0.0:8765
[+] Servidor WebSocket escuchando...
```

La aplicación móvil debe utilizar la dirección IP del equipo donde se ejecuta el backend, por ejemplo:

```text
ws://192.168.1.20:8765
```

## Comandos soportados

Todos los mensajes recibidos desde los clientes deben ser JSON.

### Movimiento de una articulación

```json
{
  "cmd": "move",
  "joint": 0,
  "angle": 45
}
```

### Control por joystick

```json
{
  "cmd": "joystick",
  "type": "height",
  "value": 50
}
```

Tipos admitidos por el código cliente: `height`, `rotation`, `x_axis`.

### Homing

```json
{
  "cmd": "homing"
}
```

### Preset

```json
{
  "cmd": "preset",
  "preset": "posicion_inicial",
  "positions": [0, 45, -30, 0, 0, 50]
}
```

### Detener movimiento

```json
{
  "cmd": "stop"
}
```

### Reset

```json
{
  "cmd": "reset"
}
```

### Parada de emergencia

```json
{
  "cmd": "emergency_stop"
}
```

### Ping

```json
{
  "cmd": "ping"
}
```

## Respuestas del servidor

Comando válido:

```json
{
  "status": "ok",
  "cmd": "move",
  "esp_response": "respuesta del ESP32"
}
```

Ping:

```json
{
  "status": "pong",
  "esp_response": "respuesta del ESP32"
}
```

Comando desconocido:

```json
{
  "status": "error",
  "message": "Comando desconocido: ejemplo"
}
```

JSON inválido:

```json
{
  "status": "error",
  "message": "JSON inválido"
}
```

## Arquitectura

```text
App móvil (Expo/React Native)
             |
             | WebSocket :8765
             v
Servidor Python (app.py)
             |
             +-- Puerto serial USB -- ESP32
             |
             +-- ESP32 WebSocket ---- ESP32
             |
             v
       Brazo robótico
```

## Directorio

- `app.py`: servidor WebSocket y distribución de comandos.
- `esp32_transport.py`: selecciona automáticamente transporte serial o WebSocket.
- `esp32_ws_client.py`: cliente WebSocket para comunicación con el ESP32.
- `serial_handler.py`: comunicación serial a través de PySerial.
- `test_serial_send.py`: prueba manual de envío por serial.
- `test_ws_send.py`: prueba manual de envío por WebSocket.
- `requirements.txt`: dependencias del proyecto.

## Pruebas manuales

Prueba de transporte serial:

```bash
python test_serial_send.py
```

Prueba de transporte WebSocket:

```bash
python test_ws_send.py
```

Para comprobar la conexión desde el móvil, primero inicia el backend y verifica que el servidor escucha en el puerto configurado. Los logs de consola muestran conexiones, comandos y respuestas del ESP32.

## Troubleshooting

### Puerto serial ocupado o no encontrado

Comprueba que:

1. El puerto configurado coincide con el ESP32 conectado.
2. Ningún monitor serial ni otra aplicación tiene abierto el puerto.
3. El ESP32 está alimentado y conectado por USB.
4. En macOS, ejecutaste `ls /dev/tty.*` después de conectar el dispositivo.

### El cliente WebSocket no puede conectarse

Verifica que:

1. El backend está ejecutándose.
2. El puerto no está bloqueado por el firewall.
3. Cliente y servidor están en la misma red.
4. La app móvil usa la IP local del equipo y no `localhost`.

### Los comandos llegan pero el ESP32 no responde

Verifica que:

1. `ESP32_WS_URI` no está definida cuando quieres usar serial.
2. El puerto serial o la URI WebSocket son correctos.
3. La velocidad serial coincide con la configuración del firmware (`115200` por defecto).
4. El firmware del ESP32 está conectado y procesando comandos JSON.

## Notas

- El servidor mantiene varias conexiones WebSocket simultáneamente.
- En modo serial, cada comando se envía y el backend espera 0.2 segundos antes de leer las líneas disponibles.
- En modo WebSocket, la respuesta se recibe directamente del ESP32.
- El comando `send_command` del transporte serial agrega automáticamente el salto de línea requerido por `serial_handler.py`.
