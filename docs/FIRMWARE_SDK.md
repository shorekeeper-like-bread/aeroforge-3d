# AEROFORGE Firmware SDK

Firmware is TypeScript. The types below are injected into the editor as globals, so no imports are needed. The canonical
definition is `src/engine/firmware/sdk.d.ts`; this page explains how to use it.

## Program shape

**Low-level mode**: you are the whole flight stack.

```ts
export function init(hw: Hardware): void {}
export function loop(dt: number, sensors: Sensors, rc: RcInput, state: FcState, api: FcApi): void {}
```

**Autonomy mode**: a verified stock stabilizer flies, you command it.

```ts
export function init(hw: Hardware): void {}
export function missionLoop(dt: number, sensors: Sensors, rc: RcInput, nav: Autopilot, api: FcApi): void {}
```

`init` runs once per boot, `loop` at the FC rate (500 Hz, 1000 Hz on the H743), `missionLoop` at 50 Hz.
Module-level variables survive between ticks and are lost on a reset, exactly like RAM.

`export` is optional: the flight controller looks for functions called `init`, `loop` and `missionLoop`. A program needs
either `loop` or `missionLoop`, not both. Every program is a module and runs in strict mode. Syntax errors stop the flash
and are marked in the editor; type errors are listed but do not stop you, just like on a real toolchain with warnings.

## Conventions

* Angles in radians, rates in rad/s, distances in metres, throttle 0 to 1.
* Axes are FRD: x forward, y right, z down. Roll right, pitch up and yaw clockwise are positive.
* A level, resting drone reads `imu.az ≈ -9.81`.
* IMU values are in the **flight controller's** axes. If you mounted the board rotated, rotate the readings back. In
  autonomy mode set `hw.config.boardYawDeg` in `init`.
* GPS positions are metres north and east of the home pad; `altM` is height above the home pad.

## Pins

`api.writeMotor(pin, value)` drives a **pin**, not a motor. Which motor turns is decided by the wires you soldered in the
Workbench. Auto-Wire produces the standard order:

| Motor | Quad X position | Spin | Hex X position | Spin |
| --- | --- | --- | --- | --- |
| 1 | rear right | CW | rear right | CW |
| 2 | front right | CCW | front right | CW |
| 3 | rear left | CCW | rear left | CCW |
| 4 | front left | CW | front left | CCW |
| 5 | | | right | CCW |
| 6 | | | left | CW |

## Hardware (`init`)

| Field | Meaning |
| --- | --- |
| `hw.fc` | model, `loopHz`, motor pin count, UART count, `watchdogMs`, OSD chip |
| `hw.motors[]` | one entry per motor position: `pin`, `wired`, `rpmTelemetry`, position `x` (forward) and `y` (right), `spin`, `yaw` (+1 when more thrust turns the nose clockwise) |
| `hw.sensors` | which devices answered on their bus |
| `hw.buses[]` | device, bus name, status text |
| `hw.airframe` | `massKg`, `inertia` (roll, pitch, yaw), `maxThrustN`, `yawPerThrust`, `hoverThrottle`, `motorTauS`, `nominalV`, `throttleCurve`, `yawLeadS`: computed from the parts you installed |
| `hw.lidar` | ray grid description or `null` |
| `hw.mission` | home pad and delivery zones |
| `hw.config` | writable settings of the stock stabilizer: `boardYawDeg`, `maxTiltDeg`, `maxSpeed`, `maxClimb`, `propsOut` |

## Sensors

Every optional device has an `ok` flag. When it is `false` the values are stale or zero: check it.

| Object | Fields |
| --- | --- |
| `sensors.imu` | `gx gy gz` rad/s, `ax ay az` m/s², `tempC` |
| `sensors.baro` | `ok fresh altM pressurePa tempC` |
| `sensors.gps` | `ok fresh fix sats hdop north east altM velN velE velU` |
| `sensors.compass` | `ok headingRad` |
| `sensors.flow` | `ok vx vy quality rangeM rangeOk` |
| `sensors.lidar` | `ok fresh azimuths elevations maxRangeM ranges at(az, el) sector(fromDeg, toDeg)` |
| `sensors.sonar` | `ok front right back left` |
| `sensors.battery` | `volts cellVolts amps mahUsed cells` |
| `sensors.esc` | `ok rpm[] tempC[]`, indexed by pin - 1 |

`rc` carries `throttle` (0 to 1), `roll pitch yaw` (-1 to 1), `aux1`…`aux4`, `armed`, `linkOk` and `rssi`. When the link
is lost `linkOk` is false and the sticks hold their last values: failsafe is your job.

## State

`state` is owned by the FC. Write `state.attitude`, `state.setpoint` and, if you know it, `state.position`; the OSD
horizon, the Blackbox "setpoint vs actual" traces and the 3D overlays read them.

A reset wipes your variables. What survives:

* `state.attitude`: the last estimate you wrote.
* `state.backup`: 24 numbers of backup RAM. They are zero after power-on and keep their values through every reset. The
  stock stabilizer stores attitude, rates, velocity and its integrators there, which is how it catches a tumbling drone
  after a watchdog reset.
* `state.bootCount`, `state.resetReason` and `state.uptimeS` tell you what happened.

## Arming

The arm switch only arms when the build has no fatal fault, the FC is running, the radio link is up, the throttle is below
5 % and the drone stands within 25° of level. A refused attempt needs a new flick of the switch. After a reset in mid-air
the FC arms itself again as soon as it has booted. Five crashes within a second of booting halt the FC until it is
repaired or flashed.

If the FC starts while the arm switch is already on (after a flash, a respawn or a change of stand), it refuses once with
"switch it off first". Nothing turns until you have moved the switch to off and on again. Motors that run in the bench
motor test stop at every restart of the FC and as soon as the drone is armed.

## API

| Call | Effect |
| --- | --- |
| `api.writeMotor(pin, value01)` | motor output, clamped to 0..1. Pins not written in a tick keep their last value |
| `api.setGimbal(pitch, roll)` | gimbal angles in radians |
| `api.releasePayload()` | opens the cargo pod |
| `api.setLed(hex)` / `api.setBuzzer(on)` | strip colour, buzzer |
| `api.plot(name, value)` | streams a named channel to the Blackbox (16 channels) |
| `api.log(msg)` | serial console, 40 lines/s |

## Autopilot (autonomy mode)

`nav` reads `north east altM aglM velN velE velU roll pitch yaw armed airborne positionOk`. It commands `setVelocity(north, east)`,
`setBodyVelocity(forward, right)`, `goTo(north, east)`, `setAltitude(m)`, `setClimbRate(m/s)`, `setYaw(rad)`,
`faceTo(north, east)`, `hold()`, `takeoff(altM)` and `land()`. Commands persist until replaced. `takeoff` after `land`
means take off again, so stop calling it once you want to stay down.

## Watchdog

The FC resets when a tick never returns, when ticks keep exceeding `hw.fc.watchdogMs`, or when your code throws. Motors
stop for 0.75 s, then `init` runs again. The console shows the reason and the source line.

## Yaw and rotor inertia

A motor that speeds up twists the frame at once; its propeller drag follows 0.12 to 0.2 s later. `hw.airframe.yawLeadS` is
that lead time. Send the yaw torque through a first-order low-pass with this time constant. Without it the yaw loop is
several times too strong and chatters. Templates 02 and 03 show how.

## Bench test

* **Clamp**: nothing moves. Check motor order, direction and thrust.
* **Roll / Pitch**: one free axis. Drag the handle and watch whether gyro and accelerometer have the right sign.
* **3-axis**: free attitude, fixed position. Used for step responses: the studio arms the drone, applies a stick step or a
  knock, records 1.6 s (yaw 3 s) and measures rise time, overshoot, settling and shaking.
* Step responses need a program that follows the sticks. Autonomy programs fly to places, which a stand does not allow, so
  the bench refuses to test them this way.

## Sandbox

Firmware runs in a dedicated worker without network, storage, timers or DOM. `import` is not available. Every start of the
FC gets a new thread, so nothing a program does to built-in objects survives a reset.

Known limits: callbacks of promises run only between two ticks and not at all in shared-memory mode, so do not use
`async`; a program that allocates memory without end can exhaust the memory of the browser tab before the watchdog acts.
