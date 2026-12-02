#!/usr/bin/env python3
"""Simple serial test client to send JSON commands to the ESP32 firmware.
Usage examples:
  python3 backend/test_serial_send.py --port /dev/tty.usbserial-10 --move 0 45
  python3 backend/test_serial_send.py --port /dev/tty.usbserial-10 --preset 0,45,-30,0,50
  python3 backend/test_serial_send.py --port /dev/tty.usbserial-10 --ping

This script writes a single JSON line and prints any responses.
"""

import argparse
import json
import time
import serial


def send_and_read(ser, payload, read_timeout=0.5):
    msg = json.dumps(payload) + "\n"
    ser.write(msg.encode())
    ser.flush()
    time.sleep(read_timeout)
    lines = []
    while ser.in_waiting:
        line = ser.readline().decode(errors="ignore").strip()
        if line:
            lines.append(line)
    return lines


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--port", required=True, help="Serial port to ESP32")
    p.add_argument("--baud", type=int, default=115200)
    group = p.add_mutually_exclusive_group(required=True)
    group.add_argument("--move", nargs=2, metavar=("JOINT","ANGLE"), help="Move joint to angle")
    group.add_argument("--preset", help="Comma-separated positions for all servos")
    group.add_argument("--homing", action="store_true", help="Run homing")
    group.add_argument("--ping", action="store_true", help="Ping")
    group.add_argument("--emergency", action="store_true", help="Emergency stop")
    args = p.parse_args()

    ser = serial.Serial(args.port, args.baud, timeout=0.1)
    time.sleep(2)

    if args.move:
        joint = int(args.move[0])
        angle = float(args.move[1])
        payload = {"cmd": "move", "joint": joint, "angle": angle}
    elif args.preset:
        parts = [float(x) for x in args.preset.split(',') if x.strip()!='']
        payload = {"cmd": "preset", "positions": parts}
    elif args.homing:
        payload = {"cmd": "homing"}
    elif args.ping:
        payload = {"cmd": "ping"}
    elif args.emergency:
        payload = {"cmd": "emergency_stop"}
    else:
        print("No command")
        return

    print('Sending:', json.dumps(payload))
    lines = send_and_read(ser, payload, read_timeout=0.25)
    if lines:
        print('Responses:')
        for L in lines:
            print(L)
    else:
        print('No response (try increasing read timeout)')

    ser.close()


if __name__ == '__main__':
    main()
