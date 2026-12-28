# AEROFORGE-3D: Architecture

AEROFORGE-3D is one application with three workspaces that share a single source of truth, the `DroneBuild`.

```
 Workbench (assemble + wire)  ──►  Firmware IDE (write + flash + bench)  ──►  Flight Arena (fly + debug)
            │                                   │                                    │
            └───────────────► DroneBuild ◄──────┴────────── firmware image ──────────┘
```

Nothing downstream reads catalog marketing numbers. `compileDrone(build)` turns the assembled parts and wires into a
`DroneModel` (mass, inertia, rotors, pin routing, sensor poses, contact probes), and that model is the only thing the
physics engine knows about.

## 1. Threads

| Thread | Owns | Never does |
| --- | --- | --- |
| Main | React UI, Three.js rendering, Monaco, replay ring buffer | physics, user code |
| Sim worker | `SimSession`: 500 Hz physics, sensors, wind, city BVH, watchdog | DOM, rendering |
| Firmware worker | user firmware, stock stabilizer | anything else; network and storage globals are removed |
| esbuild worker | TypeScript to JavaScript transpile | |

```
 Main ──postMessage──► Sim worker ◄══ lock-step mailbox ══► Firmware worker
   ▲                       │            (SharedArrayBuffer + Atomics,
   └── telemetry batches ──┘             or MessagePort when not isolated)
```

### 1.1 Lock-step mailbox

One firmware tick is a synchronous hardware exchange: the sim writes a sensor frame, the firmware computes, the sim
reads motor commands. With `SharedArrayBuffer`, the sim blocks in `Atomics.wait(…, hangTimeoutMs)`. If the wait times
out, the firmware is hung: that *is* the watchdog. The worker is terminated, motors go to 0 %, and a new worker boots
while the airframe keeps falling in the simulation.

Without cross-origin isolation the same typed-array frame is transferred back and forth over a `MessagePort`, and the
timeout becomes a timer. Both links implement `FcLink`, so `SimSession` does not know which one is in use.

### 1.2 Watchdog policy

| Condition | Detection | Result |
| --- | --- | --- |
| Hard hang (`while(true){}`) | no reply inside `hangTimeoutMs` | terminate worker, reset reason `WATCHDOG` |
| Budget overrun | loop body slower than the FC's `maxTickMs`, leaky bucket reaches 4 | reset reason `WATCHDOG` |
| Exception | caught in the firmware worker, stack mapped to source lines | reset reason `EXCEPTION` |
| Supply below brown-out | FC 5 V rail drops out in the electrical model | reset reason `BROWNOUT` |

Every reset costs `BOOT_TIME_S` of simulated time with motors at 0 %.

Every life of the flight controller gets a fresh thread: prototypes that a program has tampered with never survive a
reset. A long gap in real time (a sleeping computer, a paused tab) is not a hang.

### 1.3 From text to a running program

1. `compile.ts`: esbuild turns the program into an ES module's CommonJS form with a source map. It appends `export {};`, so
   that strict mode applies and errors appear when flashing instead of in the air. If something is still open where the
   program ends, the message is taken from a second pass over the program alone.
2. `FirmwareImage {name, code, map}` is plain data: stored, posted to the simulation, flashed.
3. `workerCore.ts` seals the global scope (allow-list of language globals, no `Function` or `eval`), `program.ts` evaluates
   the image and returns `init`, `loop`, `missionLoop`. Exceptions are mapped back to line and column of the source.

## 2. Time

* Physics: fixed `dt = 0.002 s`. The sim worker keeps an accumulator against `performance.now()` scaled by `timeScale`.
  Backlog beyond 100 ms is dropped, so a stall never causes a spiral.
* Firmware: one call per physics step, two on the 1 kHz H743 (with an extra IMU sample at the half step).
* Rendering: the main thread keeps the last 60 s of 500 Hz records in a typed-array ring. Every frame samples that ring
  at `renderTime` and interpolates between two records. Live view and replay are the same code path; replay only moves
  `renderTime`.
* React: telemetry reaches the store at 16 Hz.
* Garbage: the 500 Hz path creates no objects. What remains are short-lived boxed doubles where values cross calls V8 does
  not inline, about 2 to 3.5 kB per step. Measured over a simulated minute: longest collection 0.33 ms. Number fields of
  hot classes must be initialised in the class body (`x = 0;`): a bare `x: number;` starts as `undefined` and makes V8 box
  every later store.

## 3. Source layout

```
src/
  engine/
    math/        Vec3, Quat, Mat3, Mat4, AABB, OBB, Ray, seeded RNG. No dependencies.
    catalog/     component specs, registry, frame geometry and sockets
    workbench/   build model, poses, compatibility rules, circuit graph, auto-wire, presets, pre-flight audit
    physics/     mass properties, BVH, propulsion, battery, contacts, wind, sensors, DronePhysics, performance figures
    firmware/    SDK typings, runtime, worker, links, transpiler, stock stabilizer, templates, bench rig
    city/        seeded city generator, traffic
    sim/         SimSession, sim worker, client, telemetry layout, replay ring
    renderer/    renderer host, procedural meshes and textures, sky, city, post, overlays
  app/           shell, store, persistence
  workbench/     workspace 1 UI
  ide/           workspace 2 UI
  arena/         workspace 3 UI, input devices, OSD, oscilloscope
  ui/            shared controls
```

Dependency rule: `math ← catalog ← workbench ← physics ← city ← sim`. `engine/**` never imports React, and only
`engine/renderer/**` imports Three.js. Engine modules use explicit `.ts` import specifiers and erasable syntax, so Node
can run them unbundled in scripts, tests and `worker_threads`.

## 4. Data contracts

* `DroneBuild` (JSON, versioned): frame id, parts `{socketId, componentId, config}` and wires `{id, a, b}`. One socket holds
  one part, so the socket id is the part's identity. Wire ids are canonical: the same two pads always give the same id.
* `ResolvedCircuit`: powered parts, issues, pin → motor routing, device → bus bindings, `canArm`.
* `DroneModel`: numbers only; rebuilt from the build plus a damage mask when something breaks or is dropped.
* `FcFrame`: fixed `Float64Array` layout for sensors in and commands out (`firmware/fcFrame.ts`).
* `TelemetryRecord`: fixed `Float32Array` stride (`sim/telemetry.ts`), one record per physics step.

## 5. Coordinate systems

| Frame | x | y | z | Used by |
| --- | --- | --- | --- | --- |
| World | East | Up | South | physics, rendering |
| Body | right | up | back | physics, rendering, component positions |
| FRD | forward | right | down | everything the firmware sees |

World and body share Three.js conventions, so rendering needs no conversion. `FRD = (-z, x, -y)` is a proper rotation;
it is applied once, at the sensor boundary. Roll is positive right wing down, pitch positive nose up, yaw positive
clockwise seen from above. Heading 0 is north (`-z`).

## 6. Rendering budget

The arena must stay below 150 draw calls including shadow, reflection, bloom and split-screen passes.

* City: one `InstancedMesh` per archetype (buildings, rooftop units, trees, cars, lamps…).
* Drone: static geometry merged per material; propellers instanced; one blur-disc mesh per rotor set.
* Cables: one merged tube mesh with vertex colours.
* One `WebGLRenderer` is shared by all workspaces. Views own their GPU resources through a `Disposer`, and tests compare
  `renderer.info.memory` before and after a workspace round trip.

## 7. Failure containment

* NaN guard: after each step the state is checked; a non-finite state is replaced with the previous pose at rest and
  counted in `nanTrips`. Tests assert that this guard never fires.
* Worker errors are surfaced in the IDE console and never reject into React.
* WebGL context loss: Three.js uploads geometry and images again, `RenderHost.onRestore` redraws what only existed on the
  GPU (reflection map, shadow map). `hostProblem()` tells why a browser cannot draw; the rest of the interface still works.
* Loading a build validates it against the registry; unknown parts are reported, not silently dropped.

## 8. Workbench

* `WorkbenchScene` lives outside React. It receives a build, a mode and a selection, and reports what the user did
  (`place`, `slide`, `connect`, `rewire`…). `actions.ts` turns that into pure edits of the `DroneBuild` and tells the user
  what happened. Everything the 3D view can do can also be done in the side panels, by keyboard and screen reader.
* Every edit goes through `useBuild.edit(change)`: pure function in, new build out. That gives undo, redo and autosave for
  free. Edits of one slider drag share a key and count as one step.
* `analyse(build)` runs the pre-flight audit, `compileDrone` and the performance figures once per build and caches them.
  The figures on the bench and the drone in the arena therefore come from the same model.
* The view only draws when something changed: an idle bench costs no GPU time.
* `window.__aeroforge` (`app/probe.ts`) is a read-only window for the end-to-end tests: frame and draw-call counters, GPU
  memory, the current build, and `pointOf('fc.M1')` for the place of a pad on the screen.

## 9. Firmware editor and test bench

* Three stores: `programs.ts` (files), `firmwareStore.ts` (what is on the flight controller, shared with the arena) and
  `standStore.ts` (the running bench). A drone without a program of the user gets the template that suits its parts.
* `SimClient` starts the simulation worker and shares its record ring. Pages without cross-origin isolation get the records
  posted. Leaving the workspace terminates the simulation, which terminates the firmware thread. A hidden page pauses it.
* `StandScene` draws from the ring at screen rate; React reads a copy of the latest record 15 times per second.
* `DroneRig` is the drone for bench and arena: static geometry merged per material, instanced rotors, motion-blur discs
  computed from the real rotor speed and exposure time. Broken or lost parts vanish from the index buffer, and come back
  when the replay goes back in time.

## 10. City

* `generateCity(seed)` gives the same city for the same seed, in the page and in the simulation worker, so only the seed is
  sent. A city is about 24 thousand boxes, cylinders and spheres (`prims`), 960 buildings, a helipad and delivery zones.
* **What is drawn is what is hit.** The instance matrices of the renderer and the BVH of the physics are filled from the
  same list. There is no separate collision mesh that could drift away from the picture.
* Traffic has no state: the place of every car is a function of time (see `PHYSICS_AND_ELECTRONICS.md`, section 9). Physics
  and picture therefore agree without exchanging anything, and a replay shows the cars where they were.
* Buildings are shaded, not modelled: windows, rooms behind the glass (ray against box in the shader), lit offices at night
  and shop fronts come from one material. Each archetype is one `InstancedMesh`.
* Shadows: a far map that is redrawn when the sun moves, and a near map that follows the drone. Rain adds a planar
  reflection. All passes together, measured at 1440 × 860:

| View | Draw calls |
| --- | --- |
| Chase, FPV | 46 to 60 |
| Split screen | 76 to 86 |
| Split screen, rain, LiDAR drone | 112 |
| The same after a crash with every part loose | 121 |

* `ArenaScene.warm()` compiles all shaders before the first picture without blocking the page. A new seed disposes the old
  city completely; the end-to-end suite compares GPU memory and threads after repeated switches.

## 11. Flight arena

* `arenaStore.ts` owns the running flight: `SimClient`, `ArenaScene`, `Playback` and `Pilot`. React reads a record 15 times
  per second for text; picture, OSD and charts read the ring at their own rate outside React.
* **Playback.** The ring holds the last 60 s at 500 records/s in one typed array, allocated once. Pausing sets the time
  scale of the simulation to 0. Any moment of the ring can then be shown; playing from the past runs to the newest record and
  the flight goes on from there. Live and replay use the same drawing code, because both only read a record.
* **Input.** Keyboard, on-screen sticks and the Gamepad API feed one `Pilot`. The last device that moved wins. Losing the
  window's focus or unplugging a controller centres the sticks.
* **Goggles.** The FPV picture passes through the simulated video link: no camera, no transmitter or no power means no
  picture, distance and walls mean noise. The OSD needs an OSD chip on the flight controller.
* **Blackbox.** `blackbox.ts` maps record slots to charts and CSV columns (pure, unit-tested). `scope.ts` draws all charts from
  one loop with a shared time axis and cursor. When there are more samples than pixels, each group becomes a stroke from its
  minimum to its maximum, so a spike of one record stays visible. The motor chart reads the FC pin that the motor is wired to:
  a swapped wire is visible as such.
* The CSV holds every record of the ring. The oldest 100 records are left out because the simulation keeps writing meanwhile.

## 12. Windows app

`desktop/` wraps the unchanged web build in Electron. It has a `package.json` of its own, so the web app and its CI never install
Electron. The files are served as `app://studio/` with the isolation headers, therefore simulation and firmware share memory as
they do in the browser. The page has no access to Node, and a content policy plus a request filter keep every request inside the
package. If the page dies, for example because a program used up the memory, a dialog offers to restart it. `npm run desktop:test` runs the
end-to-end tests against the packaged program. Details: [desktop/README.md](../desktop/README.md).
