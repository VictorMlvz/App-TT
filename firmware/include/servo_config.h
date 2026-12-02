#ifndef SERVO_CONFIG_H
#define SERVO_CONFIG_H

#define NUM_SERVOS 5

// Default GPIO mapping (editable)
constexpr int SERVO_PINS[NUM_SERVOS] = {
  32, // Joint 0 - Base
  33, // Joint 1 - Shoulder
  25, // Joint 2 - Elbow
  26, // Joint 3 - Wrist
  27  // Joint 4 - Gripper
};

// LEDC channel mapping (one per servo)
constexpr int SERVO_CHANNELS[NUM_SERVOS] = {
  0, // Joint 0
  1, // Joint 1
  2, // Joint 2
  3, // Joint 3
  4  // Joint 4
};

// Joint names for reference (not used in low-level logic)
constexpr const char* SERVO_NAMES[NUM_SERVOS] = {
  "Base",
  "Shoulder",
  "Elbow",
  "Wrist",
  "Gripper"
};

// Min/max angles per joint (degrees)
// Gripper uses 0-100 to represent open/close percentage.
constexpr float SERVO_MIN_ANGLE[NUM_SERVOS] = {
  -150.0, // base
  -90.0,  // shoulder
  -90.0,  // elbow
  -90.0,  // wrist
  0.0     // gripper
};

constexpr float SERVO_MAX_ANGLE[NUM_SERVOS] = {
  150.0,
  90.0,
  90.0,
  90.0,
  100.0
};

// PWM settings
#define SERVO_PWM_FREQ 50            // 50Hz for standard servos
#define SERVO_PWM_RESOLUTION 16     // 16-bit resolution for ledc

// Pulse width boundaries in microseconds
#define SERVO_PULSE_MIN_US 1000
#define SERVO_PULSE_MAX_US 2000
#define SERVO_PERIOD_US 20000

#endif // SERVO_CONFIG_H
