/**
 * 01 · BLANK STARTER
 *
 * The smallest useful program. It reports the hardware it finds, streams the gyro to the Blackbox and passes the
 * throttle stick straight to the motors. It does NOT stabilize anything: use it on the bench, not in the air.
 *
 * init() runs once after every boot, loop() 500 times per second (1000 on the H743).
 * Point at any name in this file to read what it means.
 */

/** Nothing balances the drone yet, so keep the motors gentle. */
const MAX_OUTPUT = 0.3;

let report: string[] = [];
let motors: readonly MotorPin[] = [];

export function init(hw: Hardware): void {
  motors = hw.motors;
  report = [
    `${hw.fc.model} flight controller, ${hw.fc.loopHz} loops per second`,
    `${motors.length} motors, ${(hw.airframe.massKg * 1000).toFixed(0)} g, hovers at ${(hw.airframe.hoverThrottle * 100).toFixed(0)} % throttle`,
    ...hw.buses.map((b) => `${b.device}: ${b.bus}, ${b.status}`),
    ...motors.filter((m) => !m.wired).map((m) => `Pin ${m.pin} has no ESC signal wire`),
  ];
}

export function loop(dt: number, sensors: Sensors, rc: RcInput, state: FcState, api: FcApi): void {
  // One line per tick, so the report does not flood the console.
  const line = report.shift();
  if (line) api.log(line);

  const output = rc.armed ? rc.throttle * MAX_OUTPUT : 0;
  for (const m of motors) api.writeMotor(m.pin, output);

  api.plot('gyro roll', sensors.imu.gx);
  api.plot('gyro pitch', sensors.imu.gy);
  api.plot('gyro yaw', sensors.imu.gz);

  // Your turn. An honest first step: estimate roll and pitch from sensors.imu and write them to state.attitude.
  // The artificial horizon and the Blackbox will show them. Program 02 has a complete solution.
  void dt;
  void state;
}
