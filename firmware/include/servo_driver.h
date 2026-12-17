#ifndef SERVO_DRIVER_H
#define SERVO_DRIVER_H

#include <Arduino.h>
#include "servo_config.h"

class ServoDriver
{
public:
  void begin();
  bool moveServo(int joint, float angle); // returns true if commanded (angle clamped if needed)
  void movePreset(const float positions[NUM_SERVOS]);
  void homeAll();
  void emergencyStop();
  void getPositions(float out[NUM_SERVOS]);
  void getTargets(float out[NUM_SERVOS]);
  void updateTargets(uint32_t elapsedMs);

private:
  float currentAngle[NUM_SERVOS];
  float targetAngle[NUM_SERVOS];
  int pwmChannel[NUM_SERVOS];
  uint32_t dutyMax();
  uint32_t angleToDuty(float angle, int joint);
};

extern ServoDriver Servo;

#endif // SERVO_DRIVER_H
