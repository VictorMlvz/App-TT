import serial
import time

class ESP32:
    def __init__(self, port, baudrate=115200):
        try:
            self.serial = serial.Serial(port, baudrate)
            time.sleep(2)
            print(f"Conectado a {port}")
        except Exception as e:
            print(f"Error conectando al ESP32: {e}")
            self.serial = None

    def send(self, message):
        if self.serial:
            msg = message + "\n"
            self.serial.write(msg.encode())
        else:
            print("No hay conexión serial")
    
    def read(self):
        if self.serial.in_waiting:
            return self.serial.readline().decode().strip()
        return None
    
    def read_all(self):
        lines = []
        while self.serial.in_waiting:
            line = self.serial.readline().decode().strip()
            lines.append(line)
        return lines