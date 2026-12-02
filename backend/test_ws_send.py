#!/usr/bin/env python3
"""Simple WebSocket test client to send JSON commands to an ESP32 WebSocket server.
Usage examples:
  python3 backend/test_ws_send.py --uri ws://192.168.4.1/ws --move 0 45
  python3 backend/test_ws_send.py --uri ws://192.168.4.1/ws --preset 0,45,-30,0,50
  python3 backend/test_ws_send.py --uri ws://192.168.4.1/ws --ping

This script connects, sends one JSON message, prints the response and exits.
"""

import argparse
import asyncio
import json
import websockets


async def send_and_recv(uri, payload, timeout=5):
    async with websockets.connect(uri) as ws:
        await ws.send(json.dumps(payload))
        command = payload.get("cmd")
        loop = asyncio.get_running_loop()
        deadline = loop.time() + timeout

        while True:
            remaining = deadline - loop.time()
            if remaining <= 0:
                return None

            try:
                resp = await asyncio.wait_for(ws.recv(), timeout=remaining)
            except asyncio.TimeoutError:
                return None

            try:
                response = json.loads(resp)
            except json.JSONDecodeError:
                return resp

            # The ESP32 sends this immediately after a client connects.
            if response.get("status") == "connected":
                continue

            # For move/preset/homing/emergency/ping, wait for the matching response.
            if command == "move" and response.get("cmd") == "move":
                return resp
            if command == "preset" and response.get("cmd") == "preset":
                return resp
            if command == "homing" and response.get("status") == "homing_complete":
                return resp
            if command == "emergency_stop" and response.get("cmd") == "emergency_stop":
                return resp
            if command == "ping" and response.get("status") == "pong":
                return resp

            # Return any other valid firmware response rather than timing out.
            return resp


def build_payload_from_args(args):
    if args.move:
        joint = int(args.move[0])
        angle = float(args.move[1])
        return {"cmd": "move", "joint": joint, "angle": angle}
    if args.preset:
        parts = [float(x) for x in args.preset.split(',') if x.strip()!='']
        return {"cmd": "preset", "positions": parts}
    if args.homing:
        return {"cmd": "homing"}
    if args.ping:
        return {"cmd": "ping"}
    if args.emergency:
        return {"cmd": "emergency_stop"}
    return None


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--uri", required=True, help="WebSocket URI e.g. ws://192.168.4.1/ws")
    group = p.add_mutually_exclusive_group(required=True)
    group.add_argument("--move", nargs=2, metavar=("JOINT","ANGLE"))
    group.add_argument("--preset")
    group.add_argument("--homing", action="store_true")
    group.add_argument("--ping", action="store_true")
    group.add_argument("--emergency", action="store_true")
    args = p.parse_args()

    payload = build_payload_from_args(args)
    if payload is None:
        print("No payload built")
        return

    print('Sending to', args.uri, payload)
    resp = asyncio.run(send_and_recv(args.uri, payload))
    if resp is None:
        print('No response (timeout)')
    else:
        try:
            print('Response:', json.dumps(json.loads(resp), indent=2))
        except Exception:
            print('Response (raw):', resp)


if __name__ == '__main__':
    main()
