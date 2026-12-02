#include "servo_driver.h"
#include "servo_config.h"

ServoDriver Servo;

uint32_t ServoDriver::dutyMax()
{
  // For 16-bit resolution: 2^16 - 1 = 65535
  return (1 << SERVO_PWM_RESOLUTION) - 1;
}

uint32_t ServoDriver::angleToDuty(float angle, int joint)
{
  // Clamp angle to valid range
  if (angle < SERVO_MIN_ANGLE[joint])
  {
    angle = SERVO_MIN_ANGLE[joint];
  }
  if (angle > SERVO_MAX_ANGLE[joint])
  {
    angle = SERVO_MAX_ANGLE[joint];
  }

  // Normalize angle to 0-1 range (0 = min angle, 1 = max angle)
  float angleRange = SERVO_MAX_ANGLE[joint] - SERVO_MIN_ANGLE[joint];
  float normalizedAngle = (angle - SERVO_MIN_ANGLE[joint]) / angleRange;

  // Map to pulse width (1000-2000 microseconds)
  uint32_t pulseUs = SERVO_PULSE_MIN_US +
                     (uint32_t)(normalizedAngle * (SERVO_PULSE_MAX_US - SERVO_PULSE_MIN_US));

  // Convert pulse width to duty cycle
  // duty = (pulseUs / periodUs) * dutyMax
  uint32_t maxDuty = dutyMax();
  uint32_t duty = (pulseUs * maxDuty) / SERVO_PERIOD_US;

  return duty;
}

void ServoDriver::begin()
{
  // Initialize servo state
  for (int i = 0; i < NUM_SERVOS; ++i)
  {
    currentAngle[i] = 0.0f;
  }

  // Configure LEDC channels and attach GPIO pins
  for (int i = 0; i < NUM_SERVOS; ++i)
  {
    int channel = SERVO_CHANNELS[i];
    int pin = SERVO_PINS[i];

    // Setup LEDC channel: frequency and resolution
    ledcSetup(channel, SERVO_PWM_FREQ, SERVO_PWM_RESOLUTION);

    // Attach GPIO pin to LEDC channel
    ledcAttachPin(pin, channel);

    // Write initial PWM duty cycle (home angle = 0°)
    uint32_t homeDuty = angleToDuty(0.0f, i);
    ledcWrite(channel, homeDuty);
  }
}

bool ServoDriver::moveServo(int joint, float angle)
{
  if (joint < 0 || joint >= NUM_SERVOS)
  {
    return false;
  }

  if (angle < SERVO_MIN_ANGLE[joint])
  {
    angle = SERVO_MIN_ANGLE[joint];
  }
  if (angle > SERVO_MAX_ANGLE[joint])
  {
    angle = SERVO_MAX_ANGLE[joint];
  }

  currentAngle[joint] = angle;

  // Write PWM duty cycle to physical servo
  uint32_t duty = angleToDuty(angle, joint);
  int channel = SERVO_CHANNELS[joint];

  Serial.printf("Joint %d | GPIO %d | Channel %d | Duty %lu\n",
                joint,
                SERVO_PINS[joint],
                channel,
                duty);

  ledcWrite(channel, duty);

  return true;
}

void ServoDriver::movePreset(const float positions[NUM_SERVOS])
{
  for (int i = 0; i < NUM_SERVOS; ++i)
  {
    moveServo(i, positions[i]);
  }
}

void ServoDriver::homeAll()
{
  for (int i = 0; i < NUM_SERVOS; ++i)
  {
    moveServo(i, 0.0f);
  }
}

void ServoDriver::emergencyStop()
{
  // Emergency stop simply moves all servos to a safe default state.
  homeAll();
}

void ServoDriver::getPositions(float out[NUM_SERVOS])
{
  for (int i = 0; i < NUM_SERVOS; ++i)
  {
    out[i] = currentAngle[i];
  }
}
