# Physics and electronics

SI units throughout. Body axes: x right, y up, z back. `R` rotates body to world. `ρ = 1.225 kg/m³`, `g = 9.80665 m/s²`,
`dt = 0.002 s`.

## 1. Mass properties (`physics/massProperties.ts`)

Each part contributes one or more primitive solids with mass `m_i`, centre `r_i`, orientation `R_i` and a local tensor:

| Solid | Principal moments |
| --- | --- |
| Box `(a,b,c)` along x,y,z | `m/12·(b²+c², a²+c², a²+b²)` |
| Cylinder radius `r`, height `h`, axis y | `(m(3r²+h²)/12, m r²/2, m(3r²+h²)/12)` |
| Sphere radius `r` | `2/5·m r²` |

```
M     = Σ m_i
r_cm  = Σ m_i r_i / M
I     = Σ [ R_i I_i R_iᵀ + m_i ( (d_i·d_i) E − d_i d_iᵀ ) ],   d_i = r_i − r_cm      (parallel axis theorem)
```

Consequences that tests check: sliding a battery of mass `m_b` by `Δ` moves the centre of mass by exactly `m_b Δ / M`;
the tensor is symmetric positive definite and obeys the triangle inequality of principal moments.

When mass is lost in flight (`r_cm → r_cm'`), the state variable is the new centre of mass, a material point of the
remaining body: `p' = p + R(r_cm' − r_cm)`, `v' = v + (R ω) × R(r_cm' − r_cm)`; `ω` is unchanged.

## 2. Rigid body (`physics/dronePhysics.ts`)

```
p̈ = F/M − g ŷ
I ω̇ = τ − ω × (I ω + h),      h = Σ J_i s_i Ω_i a_i      (rotor momentum, body axes)
q̇ = ½ q ⊗ ω
```

* `ω` is advanced with RK4 on Euler's equation, with the external torque held constant over the step.
* `q` is advanced with the exponential map `q ← q ⊗ exp(ω̄ dt)`, `ω̄` being the mean of the old and new rate, then
  normalised.
* `v ← v + a dt`, `p ← p + v dt + ½ a dt²`, exact for constant acceleration.

## 3. Propulsion (`physics/propulsion.ts`)

`Ω` rotor speed in rad/s, `n = Ω/2π`, `D` diameter, `R_p = D/2`, spin sign `s = +1` counter-clockwise seen from above,
`a` rotor axis, `v_hub` hub velocity through the air, `J_a = (v_hub·a)/(n D)` advance ratio.

```
T = kT ρ n² D⁴ · f_J · f_ge · f_vrs · f_hand
Q = kQ ρ n² D⁵ · g_J · g_hand
f_J   = clamp(1 − J_a/J_0, −0.2, 1.15),    J_0 = 1.2 · pitch/D
f_ge  = 1 / (1 − (R_p / 4h)²),             h ≥ R_p/2          (Cheeseman–Bennett)
f_vrs = 1 − 0.25 · bump(descent rate / induced velocity)      (vortex ring state, fades with forward speed)
H     = −1.2 · T · v_⊥ / (Ω R_p)                              (blade-flapping / induced drag, in the disc plane)
```

Handedness: a propeller whose moulded handedness does not match the motor's spin meets the air trailing edge first with
inverted camber, so `f_hand = −0.45` and `g_hand = 1.2`. Thrust points down and the torque-to-thrust ratio is wrong.

Force and moment about the true centre of mass, `d = r_hub − r_cm`:

```
F_i = T a + H
τ_i = d × F_i − s (Q + J Ω̇) a
```

A clockwise motor (`s = −1`) therefore yaws the frame counter-clockwise.

### 3.1 Motor

`Ke = Kt = 60/(2π KV)`. With throttle `u` and bus voltage `V`, the steady state balances motor and air torque:

```
Ke Ω + (c_q Ω²/Kt + I_0)(R_w + R_on + L_c Ω) = u V,     c_q = kQ ρ D⁵ / 4π²       → Ω_target (Newton, convex)
Ω̇   = (Ω_target − Ω)(1 − e^(−dt/τ_m))/dt,   limited by the torque the ESC's current limit allows
I_m = max(0, (Q + J Ω̇)/Kt + I_0)
P   = Ke Ω I_m + I_m² (R_w + R_on)
```

`L_c Ω` is the voltage lost while the phase current changes over at each commutation. Without it a 2306 motor would draw
about 150 A at full throttle; with it the catalog motors land on their published bench figures (checked by
`node scripts/calibrateThrust.ts`). DShot ESCs limit the phase current; a PWM ESC does not measure it.

`τ_m` is the catalog spool time scaled by the actual rotor-plus-propeller inertia, so a heavy propeller spools slower.

### 3.2 ESC thermal model

```
C_th dT/dt = I_m² R_on − h_c (1 + 0.04 |v_air|)(T − T_amb)
```

Above 100 °C the output limit ramps from 100 % to 40 % at 130 °C. At 150 °C the ESC burns out: its motors stop for good
and the renderer emits smoke. `h_c` is chosen so the continuous rating settles near 95 °C in still air.

### 3.3 Battery

```
V = [ V_oc + sqrt(V_oc² − 4 P(V) R_int) ] / 2,     P = P_avionics + Σ P_i(V)     (the same as V = V_oc − I R_int)
```

`P` depends on `V`, so the bus is solved implicitly each step (up to six secant iterations on a monotonic function).
An explicit one-step delay would oscillate for high-resistance Li-ion packs. `R_int` rises below 15 % SoC. The low-voltage
cutoff limits ESC output under 3.0 V/cell LiPo (2.6 V Li-ion). If the bus falls below the regulator drop-out the 5 V rail
collapses and the FC resets with `BROWNOUT`.

## 4. Aerodynamics of the airframe

```
v_rel = Rᵀ (v − w(p,t))
F_d   = −½ ρ |v_rel| (CdA ∘ v_rel)        applied at the centre of pressure
τ_d   = r_cp→cm × F_d − c_ω ∘ ω |ω|
```

## 5. Urban wind (`physics/urbanWind.ts`)

Built from BVH queries at 50 Hz and low-passed, so the 500 Hz loop sees a smooth field.

1. Base wind with shear: `U(y) = U_10 (max(y,2)/10)^0.22`.
2. Canyon: rays left and right of the wind. If both hit within 60 m, the gap `g` channels the flow:
   `k = 1 + 0.55 (1 − g/60) · c`, where `c` measures how parallel the walls are to the wind.
3. Wake: a ray against the channelled wind. A wall at distance `d` with height `H_b` above the drone shelters the mean
   flow by `0.85 e^(−d / 2.5 H_b)` and raises turbulence. Near the wall a recirculation component points back at it.
4. Windward face: a ray with the wind. The stream slows down, climbs over the upper part of the wall and dives in front
   of the lower part.
5. Turbulence: three Ornstein–Uhlenbeck processes, `σ = σ_0 + 0.25 U · wake`, length scale growing with altitude.
6. Gusts injected from the fault panel: 0.25 s rise, hold, 0.7 s decay, raised cosine.

## 6. Contacts and damage (`physics/contact.ts`)

* Probes: four landing points, body corners, motor pods and eight rim points per propeller (duct ring on ducted frames).
* Broadphase is the city BVH; narrowphase returns the deepest face of each box, sphere or the ground plane.
* Response: sequential impulses (10 iterations) with restitution 0.22 above 0.35 m/s and Coulomb friction (0.75 for the
  feet, 0.25 for blade tips), then positional projection. Impulses never add energy beyond the restitution target; a
  fuzz test checks the energy balance of every step through crashes at 70 m/s.
* Swept guard: if the centre of mass crosses a face within one step, it is moved back to the hit point.
* Damage: contact force `F = J_n / 4 ms`. A blade tip that reaches the propeller's `durabilityN` snaps; lighter hits and
  grinding contact add up. When all contacts on one arm together reach the frame's arm strength, the arm breaks. The
  solver never puts more impulse through a part than its strength allows, so a breaking propeller does not stop the drone:
  the rest of the momentum goes on into the arm, the body and whatever hits next.
* An arm takes everything on it along: motor, propeller, landing leg and its ESC, also when that ESC feeds another motor.
* A velocity change of 9 m/s in one step tears off the battery (total power loss), 5 m/s shakes the cargo off its magnet.
  Mass properties and motor routing are rebuilt after every loss.
* `FreeBody` gives the dropped parcel and the torn-out battery their own box with the same contact solver. They start
  with the velocity of their mounting point and go to sleep once they rest.

## 7. Sensors (`physics/sensorSim.ts`)

**IMU.** Specific force at the IMU position `r` (offset from the centre of mass):

```
f = Rᵀ(a_cm + g ŷ) + ω̇ × r + ω × (ω × r)
gyro  = A_fc · C · ω + b_g + n_g + vib
accel = A_fc · C · f + b_a + n_a + vib
```

`C` maps body axes to FRD. `A_fc` rotates about the vertical by the FC mounting angle: at 90° the board's forward axis
points to the drone's right, so its roll gyro measures pitch rate and its pitch gyro measures minus roll rate. Biases are
random walks. Vibration `v = mean((Ω Ke / V)²)`, more for a chipped propeller, adds noise of `0.12 v` rad/s and `6 v` m/s².
Outputs clamp at ±2000 °/s and ±16 g.

**Barometer.** ISA altitude with thermal drift, white noise and a dynamic-pressure term `½ρ|w|²` from gusts.

**GPS.** 10 Hz, 120 ms latency. 26 hemisphere rays against the BVH give the visible sky fraction `s`:
`sats = round(4 + 16 s)`, `HDOP = 0.7 / max(s, 0.06)^0.9`. Position error is an Ornstein–Uhlenbeck process whose standard
deviation is `0.35 + 14 (1 − s)^2.2` metres. Fix is lost below 5 satellites and takes two seconds to return. Spoofing
walks the reported position away at 1.6 m/s while the Doppler velocity stays honest.

**Compass.** Heading from the 30 µT horizontal field plus noise plus the stray field of the battery leads,
`B = 2·10⁻⁷ I · 0.6 mm / d²`, `d` being the distance from the mast to the nearest high-current wire of the actual build.

**LiDAR, optical flow, ToF, sonar.** BVH ray casts from the mounted pose, with range noise and drop-outs beyond maximum
range. Flow reports angular rate `v/h` and its quality falls with height and tilt.

## 8. Circuit solver (`workbench/circuitGraph.ts`)

Pads are nodes. Wires and internal copper (ground planes, battery bus bars) are unions. After the union:

1. Battery positive and negative in one net: `SHORT_VBAT_GND`, with the wire path that closes it.
2. Regulators whose inputs sit on battery and ground nets energise their output net; repeated to a fixed point.
3. A 5 V net joined to ground is `SHORT_5V_GND`. Two sources of different voltage on one net are `BACKFEED`; the higher
   voltage wins and every part on that net is checked against it (`OVERVOLTAGE`).
4. A part is powered when one of its supply pads is on a live net of an accepted voltage and its ground is on battery
   ground.
5. Signals: `FC M_n → ESC S_k → ESC OUT_k → motor`. The routing table keeps whatever the user wired, including swaps,
   one pin driving two motors, and floating pins. Two ESC outputs on one motor would short their bridges
   (`PHASE_CONFLICT`, fatal); two motors on one output stall (`PHASE_SHARED`).
6. Serial devices need their TX on an FC RX and, when they are configured by the FC, their RX on the same UART's TX.
   TX-to-TX is reported as `UART_CROSSED` and the device stays offline. I²C needs SDA and SCL on the same bus.

`canArm` is false for shorts, over-voltage, reversed polarity or an unpowered FC. Everything else is a warning: the user
is allowed to take off with a wiring mistake and find it in the Blackbox.

## 9. City traffic and daylight (`city/traffic.ts`, `city/sky.ts`)

**Traffic.** The main avenues are `SUPER = 240 m` apart, signals have the period `T = 36 s`, and cars drive at `v = 2·SUPER/T = 13.3 m/s`. The signal at crossing `(i, j)` has the phase `t/T + (i + j)/2`; north–south is green in the
first half. A car that keeps the speed `v` meets every signal in the same phase, so it never has to brake (green wave), and its
position is a closed function of time. Cars of the two directions are placed in opposite halves of the period with a margin of
0.045 T, which makes collisions at crossings impossible; a test checks all pairs.

Near cars are moving boxes for the contact solver. The contact point has the velocity of the car, so friction drags a landed
drone along and a head-on hit counts with the closing speed.

**Daylight.** The sun follows latitude 36° and declination 12°. Single scattering through a spherical atmosphere with
Rayleigh `β = (5.80, 13.56, 33.1)·10⁻⁶ m⁻¹` (scale height 8 km), Mie `4.2·10⁻⁶ m⁻¹` times the haze setting (1.2 km, `g = 0.78`)
and ozone absorption gives sky, sunlight colour and ambient light from one model. At night a full moon takes the place of
the sun.

**Limits that a pilot will notice.** A ToF sensor measures up to 8 m. A drone without GPS or optical flow in range has no
position and drifts with the wind; the Cinewhoop does so above 8 m. This is the hardware, not a fault of the program.
