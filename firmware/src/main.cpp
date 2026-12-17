#include <WiFi.h>
#include <AsyncTCP.h>
#include <ESPAsyncWebServer.h>
#include <ArduinoJson.h>
#include "servo_driver.h"
#include "servo_config.h"

// --- Configure your WiFi credentials here ---
const char *WIFI_SSID = "";
const char *WIFI_PASS = "";
const char *AP_SSID = "ESP32_Servo_AP";
const uint16_t WEBSOCKET_PORT = 80;

AsyncWebServer server(WEBSOCKET_PORT);
AsyncWebSocket ws("/ws");

void sendJsonToClient(AsyncWebSocketClient *client, JsonDocument &doc)
{
  String out;
  serializeJson(doc, out);
  if (client)
  {
    client->text(out);
  }
  else
  {
    Serial.println(out);
  }
}

void broadcastJson(JsonDocument &doc)
{
  String out;
  serializeJson(doc, out);
  ws.textAll(out);
}

void sendPositionResponse(AsyncWebSocketClient *client, const char *status, const char *cmd = nullptr, int joint = -1, float angle = 0.0f)
{
  StaticJsonDocument<256> res;
  res["status"] = status;
  if (cmd)
    res["cmd"] = cmd;
  if (joint >= 0)
    res["joint"] = joint;
  if (cmd && strcmp(cmd, "move") == 0)
    res["angle"] = angle;

  JsonArray positions = res.createNestedArray("positions");
  JsonArray targets = res.createNestedArray("targets");
  float pos[NUM_SERVOS];
  float target[NUM_SERVOS];
  Servo.getPositions(pos);
  Servo.getTargets(target);
  for (int i = 0; i < NUM_SERVOS; ++i)
  {
    positions.add(pos[i]);
    targets.add(target[i]);
  }
  sendJsonToClient(client, res);
}

void processMoveCommand(JsonDocument &cmd, AsyncWebSocketClient *client)
{
  int joint = cmd["joint"] | -1;
  float angle = cmd["angle"] | 0.0;
  if (joint < 0 || joint >= NUM_SERVOS)
  {
    StaticJsonDocument<256> res;
    res["status"] = "error";
    res["msg"] = "invalid joint";
    sendJsonToClient(client, res);
    return;
  }

  // Aquí se mueve el servo y se actualiza el PWM directamente
  Servo.moveServo(joint, angle);
  sendPositionResponse(client, "ok", "move", joint, angle);
}

void processPresetCommand(JsonDocument &cmd, AsyncWebSocketClient *client)
{
  if (!cmd.containsKey("positions"))
  {
    StaticJsonDocument<256> res;
    res["status"] = "error";
    res["msg"] = "missing positions array";
    sendJsonToClient(client, res);
    return;
  }

  JsonArray p = cmd["positions"].as<JsonArray>();
  float positions[NUM_SERVOS];
  for (int i = 0; i < NUM_SERVOS; ++i)
  {
    positions[i] = (i < (int)p.size()) ? p[i].as<float>() : 0.0;
  }

  Servo.movePreset(positions);
  sendPositionResponse(client, "ok", "preset");
}

void processHomingCommand(AsyncWebSocketClient *client)
{
  Servo.homeAll();
  sendPositionResponse(client, "homing_complete");
}

void processEmergencyStopCommand(AsyncWebSocketClient *client)
{
  Servo.emergencyStop();
  StaticJsonDocument<256> res;
  res["status"] = "ok";
  res["cmd"] = "emergency_stop";
  sendJsonToClient(client, res);
}

void processPingCommand(AsyncWebSocketClient *client)
{
  StaticJsonDocument<512> res;
  res["status"] = "pong";
  JsonArray positions = res.createNestedArray("positions");
  JsonArray targets = res.createNestedArray("targets");
  float pos[NUM_SERVOS];
  float target[NUM_SERVOS];
  Servo.getPositions(pos);
  Servo.getTargets(target);
  for (int i = 0; i < NUM_SERVOS; ++i)
  {
    positions.add(pos[i]);
    targets.add(target[i]);
  }
  IPAddress ip = (WiFi.getMode() == WIFI_AP)
                     ? WiFi.softAPIP()
                     : WiFi.localIP();

  res["ip"] = ip.toString();
  sendJsonToClient(client, res);
}

void handleCommand(JsonDocument &cmd, AsyncWebSocketClient *client)
{
  const char *c = cmd["cmd"] | "";
  if (strcmp(c, "move") == 0)
  {
    processMoveCommand(cmd, client);
  }
  else if (strcmp(c, "preset") == 0)
  {
    processPresetCommand(cmd, client);
  }
  else if (strcmp(c, "homing") == 0)
  {
    processHomingCommand(client);
  }
  else if (strcmp(c, "emergency_stop") == 0)
  {
    processEmergencyStopCommand(client);
  }
  else if (strcmp(c, "ping") == 0)
  {
    processPingCommand(client);
  }
  else
  {
    StaticJsonDocument<256> res;
    res["status"] = "error";
    res["msg"] = "unknown command";
    sendJsonToClient(client, res);
  }
}

void onWsEvent(AsyncWebSocket *server, AsyncWebSocketClient *client, AwsEventType type,
               void *arg, uint8_t *data, size_t len)
{
  if (type == WS_EVT_CONNECT)
  {
    Serial.printf("WS client %u connected\n", client->id());
    StaticJsonDocument<200> doc;
    doc["status"] = "connected";
    IPAddress ip = (WiFi.getMode() == WIFI_AP)
                       ? WiFi.softAPIP()
                       : WiFi.localIP();

    doc["ip"] = ip.toString();
    sendJsonToClient(client, doc);
  }
  else if (type == WS_EVT_DISCONNECT)
  {
    Serial.printf("WS client %u disconnected\n", client->id());
  }
  else if (type == WS_EVT_DATA)
  {
    // assemble message (may be fragmented)
    String msg;
    for (size_t i = 0; i < len; ++i)
      msg += (char)data[i];
    StaticJsonDocument<512> doc;
    DeserializationError err = deserializeJson(doc, msg);
    if (err)
    {
      StaticJsonDocument<200> r;
      r["status"] = "error";
      r["msg"] = "json parse error";
      sendJsonToClient(client, r);
      return;
    }
    handleCommand(doc, client);
  }
}

void setup()
{
  Serial.begin(115200);
  delay(100);
  Serial.println("Starting ESP32 Servo WebSocket firmware");

  Servo.begin();

  bool useAP = (WIFI_SSID == nullptr) || (strlen(WIFI_SSID) == 0) || (strcmp(WIFI_SSID, "YOUR_SSID") == 0);

  if (useAP)
  {
    WiFi.mode(WIFI_AP);
    WiFi.softAP(AP_SSID);
    IPAddress ip = WiFi.softAPIP();
    Serial.println();
    Serial.print("Started SoftAP, IP: ");
    Serial.println(ip);
  }
  else
  {
    WiFi.mode(WIFI_STA);
    WiFi.begin(WIFI_SSID, WIFI_PASS);
    Serial.print("Connecting to WiFi");
    int tries = 0;
    while (WiFi.status() != WL_CONNECTED && tries < 30)
    {
      delay(500);
      Serial.print('.');
      tries++;
    }
    if (WiFi.status() == WL_CONNECTED)
    {
      Serial.println();
      Serial.print("Connected, IP: ");
      Serial.println(WiFi.localIP());
    }
    else
    {
      Serial.println();
      Serial.println("WiFi failed to connect");
    }
  }

  ws.onEvent(onWsEvent);
  server.addHandler(&ws);

  server.begin();
  Serial.println("WebSocket server started");

  IPAddress wsIp = (WiFi.getMode() == WIFI_AP)
                       ? WiFi.softAPIP()
                       : WiFi.localIP();
  /// Serial.print("WebSocket host: ");
  /// Serial.println(wsIp);
  /// Serial.print("WebSocket port: ");
  /// Serial.println(WEBSOCKET_PORT);
  Serial.print("WebSocket URL: ws://");
  Serial.print(wsIp);
  Serial.print(':');
  Serial.print(WEBSOCKET_PORT);
  Serial.println("/ws");
}

void loop()
{
  static String serialBuffer = "";
  static uint32_t lastServoUpdateMs = millis();
  uint32_t nowMs = millis();
  Servo.updateTargets(nowMs - lastServoUpdateMs);
  lastServoUpdateMs = nowMs;

  while (Serial.available())
  {
    char c = (char)Serial.read();
    if (c == '\r')
      continue;
    if (c == '\n')
    {
      String line = serialBuffer;
      serialBuffer = "";
      line.trim();
      if (line.length() == 0)
        continue;
      StaticJsonDocument<512> doc;
      DeserializationError err = deserializeJson(doc, line);
      if (err)
      {
        StaticJsonDocument<200> r;
        r["status"] = "error";
        r["msg"] = "json parse error";
        sendJsonToClient(nullptr, r);
      }
      else
      {
        handleCommand(doc, nullptr);
      }
    }
    else
    {
      serialBuffer += c;
      // guard against runaway growth
      if (serialBuffer.length() > 2048)
      {
        serialBuffer = "";
        StaticJsonDocument<200> r;
        r["status"] = "error";
        r["msg"] = "input too long";
        sendJsonToClient(nullptr, r);
      }
    }
  }

  delay(10);
}
