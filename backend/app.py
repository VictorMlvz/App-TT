import asyncio
import json
import logging
import os
from websockets.server import serve
from esp32_transport import ESP32Transport

# Configurar logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Inicializar transporte ESP32 (usa ESP32_WS_URI env para modo WebSocket, o serial por defecto)
esp = ESP32Transport()

# Almacenar clientes WebSocket activos
connected_clients = set()

# Los sliders generan objetivos absolutos frecuentes. Conservamos solo el objetivo
# más reciente por servo y enviamos a frecuencia acotada al ESP32.
pending_moves = {}
MOVE_SEND_INTERVAL = 0.033  # 30 Hz


async def send_latest_moves():
    while True:
        await asyncio.sleep(MOVE_SEND_INTERVAL)
        if not pending_moves:
            continue

        for joint, angle in list(pending_moves.items()):
            pending_moves.pop(joint, None)
            try:
                await esp.send_command({"cmd": "move", "joint": joint, "angle": angle})
            except Exception:
                logger.exception("Error enviando movimiento coalescido al ESP32")


async def handle_client(websocket, path):
    """Manejar conexión de cliente WebSocket"""
    client_address = websocket.remote_address
    logger.info(f"[+] Cliente conectado: {client_address}")
    connected_clients.add(websocket)

    try:
        async for message in websocket:
            try:
                data = json.loads(message)
                cmd = data.get("cmd")

                logger.info(f"[Command] {cmd} desde {client_address}: {data}")

                # Enviar comando al ESP32 mediante la capa de transporte unificada
                if cmd == "ping":
                    response = await esp.send_command({"cmd": "ping"})
                    await websocket.send(json.dumps({"status": "pong", "esp_response": response}))

                elif cmd in ("move", "joystick", "light", "homing", "preset", "stop", "reset", "emergency_stop"):
                    # Normalizar y reenviar comando
                    payload = {"cmd": cmd}
                    # Añadir campos opcionales según comando
                    if cmd == "move":
                        payload["joint"] = data.get("joint")
                        payload["angle"] = data.get("angle")
                        # Coalescer movimientos, enviando solo el más reciente por servo
                        pending_moves[payload["joint"]] = payload["angle"]
                        continue  # No enviar aún, se enviará en send_latest_moves
                    elif cmd == "joystick":
                        payload["type"] = data.get("type")
                        payload["value"] = data.get("value")
                    elif cmd == "preset":
                        payload["preset"] = data.get("preset")
                        payload["positions"] = data.get("positions")
                    elif cmd == "light":
                        payload["brightness"] = data.get("brightness")
                        payload["colorTemperature"] = data.get("colorTemperature")
                        payload["orientationX"] = data.get("orientationX")
                        payload["orientationY"] = data.get("orientationY")

                    response = await esp.send_command(payload)
                    await websocket.send(json.dumps({"status": "ok", "cmd": cmd, "esp_response": response}))

                else:
                    await websocket.send(json.dumps({"status": "error", "message": f"Comando desconocido: {cmd}"}))

            except json.JSONDecodeError:
                logger.error(f"Error parseando JSON: {message}")
                await websocket.send(json.dumps({"status": "error", "message": "JSON inválido"}))
            except Exception as e:
                logger.exception("Error procesando comando")
                await websocket.send(json.dumps({"status": "error", "message": str(e)}))

    except asyncio.CancelledError:
        logger.info(f"[-] Cliente desconectado: {client_address}")
    finally:
        connected_clients.discard(websocket)
        logger.info(f"[-] Clientes conectados: {len(connected_clients)}")


async def main():
    """Iniciar servidor WebSocket"""
    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "8765"))
    logger.info(f"[*] Iniciando servidor WebSocket en {host}:{port}")

    move_sender_task = asyncio.create_task(send_latest_moves())
    async with serve(handle_client, host, port):
        logger.info("[+] Servidor WebSocket escuchando...")
        try:
            await asyncio.Future()  # Ejecutar indefinidamente
        finally:
            move_sender_task.cancel()
            try:
                await move_sender_task
            except asyncio.CancelledError:
                pass
            # Intentar cerrar el transporte si tiene cierre async
            try:
                await esp.close()
            except Exception:
                pass


if __name__ == "__main__":
    asyncio.run(main())
