import asyncio
import json
import logging
import websockets

logger = logging.getLogger(__name__)


class ESP32WSClient:
    def __init__(self, uri, timeout=10):
        self.uri = uri
        self.timeout = timeout
        self.websocket = None
        self._send_lock = asyncio.Lock()

    async def connect(self):
        if self.websocket and not self.websocket.closed:
            return
        logger.info(f"Conectando a ESP32 WebSocket en {self.uri}")
        self.websocket = await asyncio.wait_for(websockets.connect(self.uri), timeout=self.timeout)
        logger.info("Conectado a ESP32 WebSocket")

    async def _recv_command_response(self, payload, command):
        await self.websocket.send(payload)

        deadline = asyncio.get_running_loop().time() + self.timeout
        while True:
            remaining = deadline - asyncio.get_running_loop().time()
            if remaining <= 0:
                raise asyncio.TimeoutError("ESP32 WebSocket response timed out")

            response = await asyncio.wait_for(self.websocket.recv(), timeout=remaining)
            try:
                data = json.loads(response)
            except json.JSONDecodeError:
                return response

            if data.get("status") == "connected":
                continue

            if command == "move" and data.get("cmd") == "move":
                return data
            if command == "preset" and data.get("cmd") == "preset":
                return data
            if command == "homing" and data.get("status") == "homing_complete":
                return data
            if command == "emergency_stop" and data.get("cmd") == "emergency_stop":
                return data
            if command == "ping" and data.get("status") == "pong":
                return data

            return data

    async def send(self, message):
        if isinstance(message, dict):
            payload = json.dumps(message)
        else:
            payload = message

        try:
            command = json.loads(payload).get("cmd")
        except (json.JSONDecodeError, AttributeError):
            command = None

        async with self._send_lock:
            last_error = None

            # Drop a stale socket and retry once after a dropped/abnormal close.
            for attempt in range(2):
                try:
                    await self.connect()
                    return await self._recv_command_response(payload, command)
                except (websockets.ConnectionClosed, asyncio.TimeoutError, ConnectionError) as exc:
                    last_error = exc
                    logger.warning("ESP32 WebSocket interrupted, reconnecting (attempt %d/2)", attempt + 1)

                    if self.websocket:
                        try:
                            await self.websocket.close()
                        except Exception:
                            pass
                    self.websocket = None

                    if attempt == 0:
                        await asyncio.sleep(0.1)

            raise last_error

    async def close(self):
        if self.websocket:
            await self.websocket.close()
            self.websocket = None
