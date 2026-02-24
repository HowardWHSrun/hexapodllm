/*
 * Hexapod LLM Base Sketch — 12 servos on Teensy 4.1
 * 6 legs x 2 DOF (abduction + flexion). LLM code injected into runUserSequence().
 * All angle limits enforced here; only these 12 motors are exposed.
 */

#include <Servo.h>

// Pin map: [leg1_abduction, leg1_flexion, leg2_abduction, ... leg6_flexion]
// Teensy 4.1 — use PWM-capable pins; adjust to match your wiring
const int SERVO_PINS[12] = {
  2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13
};

Servo leg1_abduction;
Servo leg1_flexion;
Servo leg2_abduction;
Servo leg2_flexion;
Servo leg3_abduction;
Servo leg3_flexion;
Servo leg4_abduction;
Servo leg4_flexion;
Servo leg5_abduction;
Servo leg5_flexion;
Servo leg6_abduction;
Servo leg6_flexion;

const int ABDUCTION_MIN = -45;
const int ABDUCTION_MAX =  45;
const int FLEXION_MIN   = -90;
const int FLEXION_MAX   =  90;

static int clampServo(int v) { return constrain(v, 0, 180); }
static int angleToServo(int angleDeg, int center) {
  return clampServo(center + angleDeg);
}

void writeAbduction(int leg, int angleDeg) {
  int a = constrain(angleDeg, ABDUCTION_MIN, ABDUCTION_MAX);
  int s = angleToServo(a, 90);
  switch (leg) {
    case 1: leg1_abduction.write(s); break;
    case 2: leg2_abduction.write(s); break;
    case 3: leg3_abduction.write(s); break;
    case 4: leg4_abduction.write(s); break;
    case 5: leg5_abduction.write(s); break;
    case 6: leg6_abduction.write(s); break;
    default: break;
  }
}

void writeFlexion(int leg, int angleDeg) {
  int a = constrain(angleDeg, FLEXION_MIN, FLEXION_MAX);
  int s = angleToServo(a, 90);
  switch (leg) {
    case 1: leg1_flexion.write(s); break;
    case 2: leg2_flexion.write(s); break;
    case 3: leg3_flexion.write(s); break;
    case 4: leg4_flexion.write(s); break;
    case 5: leg5_flexion.write(s); break;
    case 6: leg6_flexion.write(s); break;
    default: break;
  }
}

void setup() {
  leg1_abduction.attach(SERVO_PINS[0]);
  leg1_flexion.attach(SERVO_PINS[1]);
  leg2_abduction.attach(SERVO_PINS[2]);
  leg2_flexion.attach(SERVO_PINS[3]);
  leg3_abduction.attach(SERVO_PINS[4]);
  leg3_flexion.attach(SERVO_PINS[5]);
  leg4_abduction.attach(SERVO_PINS[6]);
  leg4_flexion.attach(SERVO_PINS[7]);
  leg5_abduction.attach(SERVO_PINS[8]);
  leg5_flexion.attach(SERVO_PINS[9]);
  leg6_abduction.attach(SERVO_PINS[10]);
  leg6_flexion.attach(SERVO_PINS[11]);

  for (int leg = 1; leg <= 6; leg++) {
    writeAbduction(leg, 0);
    writeFlexion(leg, 0);
  }
  delay(500);
}

void runUserSequence() {
  // HEXAPOD_LLM_USER_CODE
}

void loop() {
  runUserSequence();
}
