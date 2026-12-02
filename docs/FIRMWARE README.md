# Firmware ESP32 para control de 5 servos

Firmware basado en Arduino para ESP32 que controla cinco servos mediante:

- WebSocket sobre WiFi en `/ws`.
- JSON recibido por el puerto serie a 115200 baudios.
- Una red WiFi propia (modo Access Point) si no se configuran credenciales.

El firmware utiliza PWM LEDC a 50 Hz con resolución de 16 bits.

## Requisitos

- Visual Studio Code.
- Extensión PlatformIO IDE.
- Un ESP32 compatible con el entorno `esp32dev`.
- Cable USB de datos.
- Cinco servos o, para pruebas, una carga adecuada con alimentación externa.
- Fuente de 5 V dedicada con suficiente corriente para los servos.

Las dependencias se descargan automáticamente con PlatformIO:

- `AsyncTCP`
- `ESPAsyncWebServer`
- `ArduinoJson` 6

## Instalación y carga

1. Abrir la carpeta `firmware` en VS Code.
2. Conectar el ESP32 por USB.
3. Configurar el modo de red en `src/main.cpp`:

```cpp
const char *WIFI_SSID = "TU_SSID";
const char *WIFI_PASS = "TU_CONTRASEÑA";
```

Dejar ambos valores vacíos para iniciar el firmware en modo Access Point:

```cpp
const char *WIFI_SSID = "";
const char *WIFI_PASS = "";
```

4. Compilar el proyecto con PlatformIO.
5. Seleccionar el puerto serie correspondiente al ESP32 y cargar el firmware.
6. Abrir el monitor serie a 115200 baudios.

Cuando se usa modo Station (WiFi configurado), el ESP32 intenta conectarse hasta 30 veces. Si no logra conexión, continúa iniciado el servidor WebSocket sin una IP de estación. Si no se configura el SSID, crea la red:

```text
SSID: ESP32_Servo_AP
IP:   192.168.4.1
```

La contraseña del punto de acceso no está configurada, por lo que la red es abierta.

## Conexión WebSocket

El servidor WebSocket escucha en el puerto HTTP 80:

- Punto de acceso: `ws://192.168.4.1/ws`
- WiFi: `ws://<IP_DEL_ESP32>/ws`

Al conectarse se envía:

```json
{"status":"connected","ip":"192.168.4.1"}
```

También se pueden introducir los mismos comandos JSON desde el monitor serie o desde un cliente serial a 115200 baudios.

## Configuración de servos

La asignación predeterminada se encuentra en `include/servo_config.h`:

| Articulación | Índice | GPIO | Canal LEDC | Rango |
|---|---:|---:|---:|---:|
| Base | 0 | 32 | 0 | -150° a 150° |
| Hombro | 1 | 33 | 1 | -90° a 90° |
| Codo | 2 | 25 | 2 | -90° a 90° |
| Muñeca | 3 | 26 | 3 | -90° a 90° |
| Pinza | 4 | 27 | 4 | 0 a 100 |

Los parámetros PWM son:

- Frecuencia: 50 Hz.
- Resolución LEDC: 16 bits.
- Pulso mínimo: 1000 µs.
- Pulso máximo: 2000 µs.
- Periodo: 20000 µs.

Los ángulos enviados fuera del rango permitido se limitan automáticamente al mínimo o máximo correspondiente.

## API WebSocket

Todos los comandos son mensajes JSON de texto.

### Mover una articulación

```json
{"cmd":"move","joint":0,"angle":45}
```

Respuesta:

```json
{"status":"ok","cmd":"move","joint":0,"angle":45,"positions":[45,0,0,0,0]}
```

El índice `joint` debe estar entre 0 y 4.

### Mover todas las articulaciones

```json
{"cmd":"preset","positions":[0,45,-30,0,50]}
```

La respuesta contiene las posiciones actuales registradas por el firmware:

```json
{"status":"ok","cmd":"preset","positions":[0,45,-30,0,50]}
```

Si el array tiene menos de cinco posiciones, las restantes se establecen en `0`. Los valores se validan y limitan según el rango de cada articulación.

### Homing

```json
{"cmd":"homing"}
```

Mueve las cinco articulaciones a `0`.

```json
{"status":"homing_complete","cmd":"homing","positions":[0,0,0,0,0]}
```

### Parada de emergencia

```json
{"cmd":"emergency_stop"}
```

Mueve todas las articulaciones al estado seguro predeterminado de `0°`.

```json
{"status":"ok","cmd":"emergency_stop"}
```

Nota: esta función realiza homing; no corta la alimentación ni desactiva físicamente los servos.

### Ping

```json
{"cmd":"ping"}
```

Respuesta:

```json
{"status":"pong","positions":[0,0,0,0,0],"ip":"192.168.4.1"}
```

### Respuestas de error

Un índice inválido:

```json
{"status":"error","msg":"invalid joint"}
```

Preset sin el campo `positions`:

```json
{"status":"error","msg":"missing positions array"}
```

JSON inválido:

```json
{"status":"error","msg":"json parse error"}
```

Comando desconocido:

```json
{"status":"error","msg":"unknown command"}
```

Los mensajes enviados por puerto serie pueden generar la respuesta adicional:

```json
{"status":"error","msg":"input too long"}
```

si el mensaje supera 2048 caracteres.

## Cableado

El ESP32 controla los servos mediante estas señales PWM:

- Joint 0/Base: GPIO 32.
- Joint 1/Shoulder: GPIO 33.
- Joint 2/Elbow: GPIO 25.
- Joint 3/Wrist: GPIO 26.
- Joint 4/Gripper: GPIO 27.

Conectar cada servo como sigue:

- Señal: el GPIO indicado.
- Alimentación positiva: fuente externa estable de 5 V.
- Tierra: común entre la fuente, el ESP32 y todos los servos.

No alimentar los servos directamente desde el pin de 5 V o 3.3 V del ESP32 si consumen una corriente considerable. Colocar capacitores adecuados cerca de la fuente y de los conectores de potencia para reducir caídas de tensión y reinicios.

## Compilar y monitorizar

Desde la terminal de PlatformIO:

```bash
cd firmware
pio run
pio run --target upload
pio device monitor -b 115200
```

Para cargar y abrir el monitor en un solo paso:

```bash
pio run --target upload && pio device monitor -b 115200
```

## Integración con el backend

El firmware puede comunicarse directamente con el backend mediante WebSocket. El backend acepta `ESP32_WS_URI` con el formato:

```text
ESP32_WS_URI=ws://<IP_DEL_ESP32>/ws
```

Si no se utiliza WebSocket, el backend también puede conectarse por el puerto serie configurando el puerto y velocidad del ESP32.
