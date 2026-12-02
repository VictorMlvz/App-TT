import os
import asyncio
import json
import logging
from serial_handler import ESP32 as SerialESP32
from esp32_ws_client import ESP32WSClient

logger = logging.getLogger(__name__)

class ESP32Transport:
    def __init__(self):
        ws_uri = os.getenv("ESP32_WS_URI")
        if ws_uri:
            self.mode = "ws"
            self.client = ESP32WSClient(ws_uri)
        else:
            port = os.getenv("ESP32_SERIAL_PORT", "/dev/cu.usbserial-0001")
            self.mode = "serial"
            self.client = SerialESP32(port=port)

    async def send_command(self, message):
        if self.mode == "ws":
            return await self.client.send(message)
        self.client.send(json.dumps(message))
        await asyncio.sleep(0.2)
        return self.client.read_all()

    async def close(self):
        if self.mode == "ws":
            await self.client.close()
