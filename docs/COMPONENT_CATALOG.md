# Component catalog

Generated from `src/engine/catalog` by `npm run docs:catalog`. Do not edit the tables by hand.

45 components in 10 groups.

## Schema

Every component is a member of the `ComponentSpec` union in `catalog/types.ts`. The shared part of the schema:

| Field | Meaning | Used by |
| --- | --- | --- |
| `massG`, `solids` | mass and the primitive solids it is spread over | mass, centre of mass and inertia tensor |
| `size` | bounding box in metres, origin at the centre of the mounting face, y up | fit rules, contact probes, meshes |
| `pads` | solder pads: id, electrical role, position | circuit graph, 3D wiring |
| `bonds` | pads that are one piece of copper | short-circuit detection through boards |
| `supply` | pads, voltage window and current | power check, avionics load on the battery |
| `regulators` | input pads, output pads, voltage, drop-out | 5 V and 12 V rails |

There are no decorative numbers: a figure that appears below is read by the solver, the physics or a mounting rule.

## Mounting rules (`workbench/compat.ts`)

| Verdict | Colour | Examples |
| --- | --- | --- |
| Fits | green | matching hub, hole pattern and clearance |
| Fits with a warning | amber | propeller tips over the centre plates, pack above the motor or ESC rating, bodies touching, propeller hand against motor spin |
| Does not fit | red | wrong hub, stator wider than the arm, propeller hits its neighbour or the duct, 4-in-1 board on an arm |

A part with a red verdict that is already installed (for example after a frame swap) keeps the drone on the ground.

## Frames

| Id | Name | Mass g | Wheelbase mm | Max prop in | Arm strength N | Payload limit g | CdA x / y / z m² | Sockets |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frame-3-cinewhoop` | 3" Cinewhoop Ducted | 98 | 142 | 3 | 420 | 190 | 0.0125 / 0.021 / 0.0125 | 28 |
| `frame-5-truex` | 5" Freestyle True-X Carbon | 142 | 225 | 5.1 | 900 | 250 | 0.0118 / 0.0205 / 0.0098 | 28 |
| `frame-5-deadcat` | 5" Deadcat Long-Range | 156 | 240 | 5.1 | 850 | 450 | 0.013 / 0.022 / 0.0096 | 28 |
| `frame-7-hframe` | 7" Heavy-Lift H-Frame | 238 | 312 | 7.1 | 1300 | 1200 | 0.0225 / 0.036 / 0.0175 | 28 |
| `frame-8-hex` | 8" Hexacopter Carbon | 455 | 460 | 8.2 | 1600 | 2500 | 0.034 / 0.062 / 0.034 | 34 |

## Motors

| Id | Name | KV | R_w mΩ | L_c µH | I_0 A | I_max A | Mass g | J_rotor kg·m² | τ ms | Cells | Hub |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `motor-1404-3800` | 1404 3800KV Micro | 3800 | 170 | 74 | 0.55 | 14 | 9.4 | 3.3e-7 | 24 | 2S to 4S | T-mount 1.5 |
| `motor-2207-1950` | 2207 1950KV Freestyle | 1950 | 62 | 41 | 1.3 | 45 | 33.2 | 2.4e-6 | 30 | 4S to 6S | M5 |
| `motor-2306-2450` | 2306 2450KV Racing | 2450 | 49 | 12 | 1.6 | 42 | 31.4 | 2.1e-6 | 25 | 3S to 5S | M5 |
| `motor-2807-1300` | 2807 1300KV Long-Range | 1300 | 56 | 80 | 1.1 | 50 | 47.5 | 5.8e-6 | 42 | 4S to 6S | M5 |
| `motor-3115-900` | 3115 900KV Heavy-Lift | 900 | 37 | 42 | 1.4 | 62 | 112 | 1.7e-5 | 58 | 4S to 8S | M5 |

## Propellers

| Id | Name | D mm | Pitch in | Blades | kT | kQ | Figure of merit | Durability N | Mass g |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `prop-3x3x3` | 3x3x3 Ducted | 76.2 | 3 | 3 | 0.157 | 0.0158 | 0.50 | 70 | 2.1 |
| `prop-5x43x3` | 5x4.3x3 Freestyle Tri-blade | 127.0 | 4.3 | 3 | 0.205 | 0.0211 | 0.56 | 120 | 4.5 |
| `prop-5x51x2` | 5x5.1x2 High-Speed Bi-blade | 127.0 | 5.1 | 2 | 0.185 | 0.0181 | 0.56 | 105 | 3.6 |
| `prop-5x35x3` | 5x3.5x3 Smooth Cine | 127.0 | 3.5 | 3 | 0.138 | 0.0123 | 0.53 | 110 | 4 |
| `prop-7x4x3` | 7x4x3 Efficiency | 177.8 | 4 | 3 | 0.191 | 0.0171 | 0.62 | 150 | 8.8 |
| `prop-8x45x3` | 8x4.5x3 Heavy-Lift | 203.2 | 4.5 | 3 | 0.212 | 0.0193 | 0.64 | 210 | 14.2 |

## ESCs

| Id | Name | Channels | Cont. / burst A | R_on mΩ | C_th J/K | h W/K | Protocol | Max cells | Current sensor | 5 V BEC | Mass g |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `esc-35a-arm` | 35A Individual Single-Arm ESC | 1 | 35 / 42 | 5.2 | 5.2 | 0.091 | PWM | 4S | no | no | 6.2 |
| `esc-60a-arm` | 60A High-Current Single ESC | 1 | 60 / 75 | 2.6 | 13 | 0.134 | DShot600 | 8S | no | no | 14.5 |
| `esc-45a-4in1` | 45A 4-in-1 Stack ESC | 4 | 45 / 55 | 3.8 | 6.4 | 0.11 | DShot600 | 6S | yes | yes | 14.8 |
| `esc-65a-4in1` | 65A 4-in-1 Pro HV ESC | 4 | 65 / 80 | 2.3 | 12.5 | 0.139 | DShot600 | 8S | yes | no | 23.5 |

## Flight controllers

| Id | Name | Loop Hz | Motor pins | UARTs | I²C | SPI | OSD chip | Baro | IMUs | Gyro noise rad/s | Tick budget ms | Mass g |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `fc-f405` | F405 Core FC | 500 | 4 | 3 | no | no | no | no | 1 | 0.012 | 4 | 6.4 |
| `fc-f722` | F722 Pro FC | 500 | 6 | 5 | yes | no | yes | yes | 2 | 0.0075 | 6 | 8.6 |
| `fc-h743` | H743 Autonomy FC | 1000 | 8 | 6 | yes | yes | yes | yes | 2 | 0.0045 | 12 | 10.2 |

## Power & receivers

| Id | Name | Mass g | Key figures |
| --- | --- | --- | --- |
| `pdb-filtered` | Filtered PDB (5V/12V BEC + Current Sensor) | 9.6 | 200 A, 5 V and 12 V rails, current sensor |
| `rx-elrs-24` | ELRS 2.4GHz Low-Latency RX | 1.3 | 4 ms latency, 2600 m clear range, loses 42 % RSSI behind a building |
| `rx-crossfire-915` | TBS Crossfire 915MHz Long-Range RX | 3.1 | 18 ms latency, 9000 m clear range, loses 15 % RSSI behind a building |

## Batteries

| Id | Name | Chemistry | Cells | Capacity mAh | C | R_int mΩ | Size mm | Mass g |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `bat-3s-1500` | 3S 11.1V 1500mAh 75C LiPo | LiPo | 3 | 1500 | 75 | 16.5 | 35.0 × 23.5 × 74.0 | 132 |
| `bat-4s-1550` | 4S 14.8V 1550mAh 100C LiPo | LiPo | 4 | 1550 | 100 | 14.8 | 37.0 × 31.5 × 76.0 | 184 |
| `bat-6s-1300` | 6S 22.2V 1300mAh 120C Racing LiPo | LiPo | 6 | 1300 | 120 | 19.2 | 38.0 × 45.5 × 77.0 | 214 |
| `bat-6s-4000-liion` | 6S 21.6V 4000mAh Li-Ion Endurance | LiIon | 6 | 4000 | 11 | 82.0 | 64.5 × 22.5 × 146.0 | 438 |
| `bat-6s-6000` | 6S 22.2V 6000mAh Heavy-Lift | LiPo | 6 | 6000 | 45 | 10.5 | 49.0 × 55.0 × 156.0 | 792 |

## Navigation & sensing

| Id | Name | Mass g | Bus | Key figures |
| --- | --- | --- | --- | --- |
| `gps-m10` | M10 GPS + QMC5883L Compass Mast | 11.5 | UART + I²C | 10 Hz, 120 ms latency, σ 0.35 m under open sky |
| `baro-dps368` | External High-Precision Barometer | 1.2 | I²C | σ 0.03 m |
| `flow-pmw3901` | PMW3901 Optical Flow + Downward ToF Rangefinder | 2.9 | UART or SPI | flow to 14 m, ToF to 8 m |
| `lidar-ss360` | 360° Solid-State 3D LiDAR Scanner | 79 | UART | 24/36/48/72 azimuths × 5 elevations (-30, -12, 0, 12, 30°), 60 m, 20 Hz |
| `sonar-quad` | 4-Way Ultrasonic Proximity Array | 26 | I²C | front, right, back, left to 4.5 m |

## FPV & imaging

| Id | Name | Mass g | Key figures |
| --- | --- | --- | --- |
| `cam-analog` | Analog Low-Latency FPV Camera | 5.8 | 118° field of view, 4 ms latency, tilt 0 to 60°, analog |
| `cam-4k` | 4K Wide-Angle Digital FPV Camera | 19.5 | 104° field of view, 28 ms latency, tilt 0 to 60°, digital |
| `cam-gimbal` | 2-Axis Motorized Gimbal Camera | 64 | 78° field of view, 35 ms latency, 2-axis gimbal, digital |
| `vtx-1w` | VTX 25–1000mW | 9.2 | 25 / 200 / 500 / 1000 mW |
| `ant-pagoda` | RHCP Pagoda Antenna | 6.1 | 1.9 dBi |
| `ant-stubby` | Stubby Whip Antenna | 2.1 | 0.6 dBi |

## Payload & utility

| Id | Name | Mass g | Key figures |
| --- | --- | --- | --- |
| `cargo-magnet` | Electromagnetic Cargo Drop Pod | 438 | 400 g parcel, released by `api.releasePayload()` |
| `led-rgb` | Programmable RGB Status LED Strip | 3.8 | 8 LEDs, `api.setLed()` |
| `buzzer-piezo` | Lost-Model Piezo Buzzer | 2.4 | `api.setBuzzer()` |
