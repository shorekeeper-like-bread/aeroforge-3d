# AEROFORGE-3D

[![CI](https://github.com/shorekeeper-like-bread/aeroforge-3d/actions/workflows/ci.yml/badge.svg)](https://github.com/shorekeeper-like-bread/aeroforge-3d/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/live_demo-open-2ea44f)](https://shorekeeper-like-bread.github.io/aeroforge-3d/)

**[Try it in your browser](https://shorekeeper-like-bread.github.io/aeroforge-3d/)**: a desktop computer with a graphics card and a keyboard is best.

**[Download it for Windows](https://github.com/shorekeeper-like-bread/aeroforge-3d/releases/latest)**: an installer or a single portable file, works offline. The files are not
signed, so SmartScreen may warn at the first start: *More info*, then *Run anyway*. How it is built: [desktop/README.md](desktop/README.md).

![Flying the drone through the procedural city](docs/images/flight.webp)

| Build and wire it | Write its firmware |
|---|---|
| ![Workbench with a 5 inch quadcopter](docs/images/workbench.webp) | ![Firmware editor beside the test stand](docs/images/firmware.webp) |

A drone engineering studio in the browser. Build a multirotor from 45 real parts, solder every wire, write its flight
controller firmware in TypeScript, test it on a bench and fly it through a procedural city. The three workspaces are one
machine: a battery slid 8 mm back changes the inertia tensor the controller has to fight, and a motor soldered to the wrong
pin turns when the program writes to that pin.

There is no physics engine underneath. Rigid body, aerodynamics, battery and heat, collision detection and sensors are
written from first principles in `src/engine` and explained in [docs/PHYSICS_AND_ELECTRONICS.md](docs/PHYSICS_AND_ELECTRONICS.md).

## Start

Node 22.18 or newer, and a browser with WebGL2.

```sh
npm install
npm run dev        # development server
npm run build      # production build in dist/
npm run preview    # serve dist/
```

A web server for `dist/` should send `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`.
Without these headers everything still works, but simulation and firmware exchange messages instead of sharing memory,
which costs about 34 µs per tick instead of 3.

## First flight in a minute

1. **Workbench**: click a starter build, for example *5" Freestyle Quad*.
2. **Flight arena**: press `T` to arm, hold `Q` to climb. Let go and the drone holds its height; `W` `A` `S` `D` fly it around, `E` brings it down.
3. Press `Space` to stop time, drag the time line back and open the **Blackbox** with the chart button.

A drone gets the firmware template that suits its parts until you flash your own.

The interface speaks English and Vietnamese (Tiếng Việt): choose at the top, next to the name of the drone. Program code, compiler
messages and product names stay English.

## Hardware assembly guide

The bench checks every step. Green mounts fit, amber ones fit with a warning, red ones do not. The *Pre-flight check* on the
right lists what is still missing.

1. **Frame.** Decides arm length, largest propeller, stator size and mounting pattern. Select it and pick another one in the
   Inspector to swap it; parts that no longer fit are marked.
2. **Motors.** Drag one onto each arm. Choose the direction of rotation so that neighbours turn in opposite ways:

   | Motor | Quad | Turns | Hexacopter | Turns |
   | --- | --- | --- | --- | --- |
   | M1 | rear right | CW | rear right | CW |
   | M2 | front right | CCW | front right | CW |
   | M3 | rear left | CCW | rear left | CCW |
   | M4 | front left | CW | front left | CCW |
   | M5 | | | right | CCW |
   | M6 | | | left | CW |

3. **Propellers.** Their hand must match the motor. A CW propeller on a CCW motor gives little thrust in the wrong direction and
   the wrong yaw torque, exactly as on a real quad.
4. **ESC.** One 4-in-1 board in the stack, or one ESC on each arm fed by a power distribution board. The current rating has to
   cover the motors at full throttle.
5. **Flight controller.** The arrow on the board points forward. If you mount it at 90° or 180°, roll and pitch of the IMU are
   swapped or inverted: correct that in the firmware.
6. **Battery.** Voltage must suit motors and ESC. Slide it along the rail until the centre of mass sits between the motors; the
   offset is shown under the 3D view. An offset costs one motor pair more power for the whole flight.
7. **Receiver, camera, video transmitter and antenna, GPS, LiDAR, optical flow, cargo pod…** Each works only when it is wired. No
   OSD chip means no numbers in the goggles, no GPS means no position hold.
8. **Wires.** Press `W` for the wiring view.
   * *Auto-wire* solders everything the standard way.
   * By hand: drag from pad to pad, or drag the end of a wire to another pad. *FC pin of motor n* in the side panel moves a
     signal wire without the 3D view.
   * Battery plus on ground is a short circuit and keeps the drone on the ground. So do over-voltage and reversed polarity.
   * Other mistakes are allowed. Swapped motor wires make the drone flip on take-off; the bench test and the Blackbox show why.

Keys in the Workbench: `W` wiring, `E` explode, `F` fit the view, `Delete` remove, `Esc` deselect, `Ctrl+Z` / `Ctrl+Y` undo and redo.
The folder and arrow buttons at the top right open and save a build as a JSON file. All parts with their data are in
[docs/COMPONENT_CATALOG.md](docs/COMPONENT_CATALOG.md).

## Firmware SDK

Firmware is TypeScript with typed globals: no imports, no timers, no DOM. A program has an optional `init` and one of two
loops. The complete reference is [docs/FIRMWARE_SDK.md](docs/FIRMWARE_SDK.md); hover over any name in the editor for its meaning.

**Low-level**: you are the whole flight stack, called 500 times per second (1000 on the H743).

```ts
let motors: readonly MotorPin[] = [];

function init(hw: Hardware) {
  motors = hw.motors;
}

function loop(dt: number, sensors: Sensors, rc: RcInput, state: FcState, api: FcApi) {
  // Damp the roll rate: a first, very small controller.
  const correction = -0.04 * sensors.imu.gx;
  for (const m of motors) api.writeMotor(m.pin, rc.armed ? rc.throttle * 0.4 - Math.sign(m.y) * correction : 0);
  api.plot('roll rate', sensors.imu.gx);
}
```

**Autonomy**: a tested stabilizer flies, you tell it where to go, 50 times per second.

```ts
let started = false;

function missionLoop(dt: number, sensors: Sensors, rc: RcInput, nav: Autopilot, api: FcApi) {
  if (!nav.armed) {
    started = false;
    return;
  }
  if (!started) {
    nav.takeoff(20);
    started = true;
    api.log('Taking off');
  }
  if (nav.airborne && nav.altM > 18 && nav.positionOk) nav.goTo(30, 0);
  if (!rc.linkOk || sensors.battery.cellVolts < 3.4) nav.land();
}
```

| Object | What it holds |
| --- | --- |
| `hw` | board, motor pins and their places, sensors that answered, mass, inertia, thrust, LiDAR grid, delivery zones |
| `sensors` | `imu` (rad/s, m/s²), `baro`, `gps`, `compass`, `flow`, `lidar`, `sonar`, `battery`, `esc`. Check `ok` before use |
| `rc` | `throttle` 0 to 1, `roll pitch yaw` −1 to 1, `aux1`…`aux4`, `armed`, `linkOk`, `rssi` |
| `state` | your `attitude`, `setpoint` and `position` for OSD and Blackbox; `backup` memory that survives a reset |
| `nav` | `takeoff`, `goTo`, `setVelocity`, `setBodyVelocity`, `setAltitude`, `setClimbRate`, `setYaw`, `faceTo`, `hold`, `land` |
| `api` | `writeMotor(pin, 0…1)`, `setGimbal`, `releasePayload`, `setLed`, `setBuzzer`, `plot(name, value)`, `log(…)` |

Roll right, pitch up and yaw clockwise are positive; angles are radians. `writeMotor` drives a **pin**: which motor turns is
decided by your wires.

The program runs in its own thread under a watchdog. When it hangs, takes too long or throws, the flight controller restarts in
the air: motors off for 0.75 s, then `init` again. The console names the line.

| Template | Shows |
| --- | --- |
| 01 Blank Starter | hardware report, sensor plots |
| 02 Stabilized Quad PID | attitude filter, cascaded PID, mixer |
| 03 Hexacopter Fault Tolerant | control allocation that survives a dead motor |
| 04 Altitude GPS Hold | position hold, return to home |
| 05 City Autonomous LiDAR Delivery | path finding between buildings, parcel drop |

**Bench test**, right of the code: clamp for motor order, seesaws for sensor signs, a 3-axis stand for step responses with rise
time, overshoot and a verdict.

## Flying

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| `Q` `E` | up, down (throttle) | `Space` | pause, play |
| `W` `S` | forward, back (pitch) | `,` `.` | one picture back, on (with `Shift`: 2 ms) |
| `A` `D` | left, right (roll) | `L` | back to live |
| `←` `→` | turn (yaw) | `C` | next camera |
| `Shift` | full stick travel | `R` | repair and return to the helipad |
| `T` | arm, disarm | `1`…`4` | AUX switches |

On-screen sticks are in the *Fly* panel (Mode 2: throttle and yaw left). Game controllers and USB radios work as soon as they are
plugged in; axes, direction, deadband and calibration are in the same panel. On a standard gamepad *Menu* arms, *View* changes the
camera, *A* pauses, *B* resets.

* **Cameras**: chase, free orbit, FPV goggles with the picture quality of the simulated radio link, split screen.
* **Weather**: time of day, clouds, haze, rain, wind up to 15 m/s with turbulence and lee behind buildings. The seed makes another city.
* **Faults**: stop any motor, lose the radio link, jam or spoof GPS, 15 m/s gust.
* **Blackbox**: the last 60 s at 500 records per second: setpoint and actual attitude, motor commands, battery, ESC heat and your
  `api.plot()` channels. Point at a chart to read all of them at that moment, click to go there, save everything as CSV.

## Tests

```sh
npm run typecheck
npm run lint
npm test           # physics, circuits, firmware, city: numerical proofs and adversarial cases
npm run e2e        # the built app in Chromium with WebGL; run "npm run build" first
npm run verify     # all of it
```

Results and the findings of each review are in [PROGRESS.md](PROGRESS.md), the design in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Known limits

* A program that allocates memory without end can exhaust the browser tab before the watchdog acts.
* Promises in firmware do not settle while memory is shared; do not use `async`.
* The ToF rangefinder sees 8 m. Without GPS, a drone above that has no position and drifts with the wind.

## License

[Apache License 2.0](LICENSE).
