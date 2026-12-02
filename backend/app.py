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

                elif cmd in ("move", "joystick", "homing", "preset", "stop", "reset", "emergency_stop"):
                    # Normalizar y reenviar comando
                    payload = {"cmd": cmd}
                    # Añadir campos opcionales según comando
                    if cmd == "move":
                        payload["joint"] = data.get("joint")
                        payload["angle"] = data.get("angle")
                    elif cmd == "joystick":
                        payload["type"] = data.get("type")
                        payload["value"] = data.get("value")
                    elif cmd == "preset":
                        payload["preset"] = data.get("preset")
                        payload["positions"] = data.get("positions")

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

    async with serve(handle_client, host, port):
        logger.info("[+] Servidor WebSocket escuchando...")
        try:
            await asyncio.Future()  # Ejecutar indefinidamente
        finally:
            # Intentar cerrar el transporte si tiene cierre async
            try:
                await esp.close()
            except Exception:
                pass


if __name__ == "__main__":
    asyncio.run(main())
