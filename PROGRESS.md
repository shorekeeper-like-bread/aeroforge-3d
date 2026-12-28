# Progress

Test numbers in this file come from real terminal runs.

| Phase | State |
| --- | --- |
| 0. Architecture, specs, scaffold | done |
| 1. Catalog, mass/inertia, circuit graph | done |
| 2. 6-DOF physics, electrical, sensors | done |
| 3. Procedural meshes, Workbench UI | done |
| 4. Firmware IDE, worker sandbox, bench rig | done |
| 5. City, shaders, flight arena | done |
| 6. Time-scrubbing, Blackbox, E2E hardening | done |

## Environment

* Windows 11, Node 26.13, npm 11.20, Chromium revision 1255.
* Playwright is pinned to 1.65.2 because that release targets the Chromium revision already installed on this machine.
* TypeScript 7 ships no in-browser `transpileModule`, so firmware is transpiled with `esbuild-wasm`.

## Phase 0

Scaffold (Vite, React, strict TypeScript, Tailwind, Zustand, Three.js, Monaco, Vitest, Playwright) and four design
documents. `docs/COMPONENT_CATALOG.md` is generated from the registry, so it cannot drift from the code.

## Phase 1

45 components in 10 categories, 5 frames with real sockets, four presets that arm with zero issues.

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `npx oxlint --deny-warnings src tests scripts` | clean |
| `npx vitest run` | 70/70 |

Proven: parallel-axis theorem against known solids; a battery slide moves the centre of mass by exactly `m_b Δ / M`;
VBAT to GND shorts found through any chain of parts; unpowered FC and sensors; swapped motor pins kept as wired.

Adversarial review found five real bugs, all fixed at the root:

1. A 12 V rail tied to a 5 V rail was missed when the 5 V regulator was evaluated first.
2. A ground pad on battery voltage was only a "no ground" warning. It is now `REVERSE_POLARITY`, fatal.
3. Two motors on one ESC output went undetected. It is now `PHASE_SHARED` and neither motor turns.
4. An unpowered F405 gave no hint that the board has no regulator.
5. Builds loaded without settings had undefined spin, hand and yaw.

## Phase 2

6-DOF rigid body, BLDC and battery model, contacts and damage, BVH, urban wind, twelve sensors, radio link, firmware
runtime, stock stabilizer and the 500 Hz `SimSession`.

| Check | Result |
| --- | --- |
| `npx tsc --noEmit`, `npx oxlint --deny-warnings src tests scripts` | clean |
| `npx vitest run` | 201/201 |
| Closed-loop hover, 10,000 ticks, wind 6 m/s with two 12 m/s gusts, all four presets | no NaN, worst excursion < 4 m, altitude spread < 0.15 m |
| 72 m flight | overshoot < 1 m, touchdown < 1.2 m/s, no damage |
| Exception at 40 m | motors off for 0.75 s, caught after a loss of 6 to 8 m |
| Step cost with firmware, wind and record | 7 to 10 µs, longest collection 0.33 ms in 60 s |

Proven: reversed propeller flips the drone, swapped motor wires tumble it, a rotated FC swaps the IMU axes and only flies
when the firmware knows, dropping 400 g adds exactly `T/m' − T/m`, a 4 cm battery slide is trimmed out by the integrators.

Adversarial review, all fixed at the root:

1. After a mid-air reset the stabilizer had lost its velocity and attitude and fell 27 m. It now keeps them in backup RAM.
2. In a slanted street the wake ray ran against the free stream, hit the side wall and cancelled the canyon wind. It now
   follows the channelled direction.
3. Class fields declared without an initial value made V8 box every number: 47 bytes per `Vec3.set`, 5 to 8 kB per step.
   Initialised fields brought the loop down to 2 to 3.5 kB and made it 2 to 3 times faster.
4. Fuzzing with random faults, 70 m/s crashes, hostile firmware output, spawning inside buildings and thin walls found no
   NaN, no tunnelling and no step that gains more energy than the motors can deliver.

## Phase 3

One renderer host, procedural meshes and canvas textures for all 45 components, HDR pipeline, and the Workbench: snap
mounts, drag and drop, rail slides, exploded view, X-ray wiring with pad-to-pad drawing and re-soldering, auto-wire, balance
and inertia overlay, live figures, pre-flight check, four starter builds, undo/redo, JSON save and load.

| Check | Result |
| --- | --- |
| `npx tsc --noEmit`, `npx oxlint --deny-warnings src tests scripts` | clean |
| `npx vitest run` | 341/341 in 14 files, 3.9 s |
| `npx vite build` | 1.0 s, 311 kB of JavaScript after gzip |
| Real mouse, touch and keyboard sessions in Chromium | select, slide, place, drag and drop, draw a wire, move a wire end, short circuit, undo, save, load: all correct, 0 console problems |
| Bench with the 5" quad | 69 draw calls, 77k triangles, 0.4 ms of main-thread time per frame, no frames while idle |
| GPU memory over six workspace switches | constant (171 geometries, 15 textures, 25 programs) |

Adversarial review, all fixed at the root:

1. Zooming with the wheel did not redraw: the controls move the camera outside of the frame callback.
2. A battery short was also reported as a missing camera signal. The video chain is now judged by copper first, power second.
3. Giving a motor a pin that another motor uses deleted the other motor's wire. It now joins the pin, as a soldering iron
   would, and the check reports it.
4. Two starter builds warned about their own parts: payload limits too low, LiDAR touching the battery.
5. Undoing the placement of a selected part left the Inspector on a part that no longer existed.
6. After a WebGL context loss the reflections were gone. They are drawn again.
7. Files with settings out of range were corrected without a word. The user is told what was changed.
8. Labels under the pointer covered the side panel, oversized propellers on a small frame were cut off, and below 1024 px
   the toolbar and figures overlapped.
9. 400 random edits on each of the four presets and five empty frames: no loose wire, no duplicate, no unreadable message,
   inertia always physical, every build survives save and load unchanged.

## Phase 4

Monaco editor with the typed SDK, esbuild in the browser, sandboxed firmware thread under a watchdog, five templates, both
program modes, and the bench: clamp, two seesaws and a 3-axis stand with motor test, radio, sensors and step response.

| Check | Result |
| --- | --- |
| `npm run typecheck`, `npx oxlint --deny-warnings src tests scripts` | clean |
| `npx vitest run` | 523/523 in 24 files, 17 s |
| `npx vite build`, then Chromium against the built files | editor, flash, crash, hang, syntax error, 6 workspace changes: 0 console problems |
| `while (true)` in flight | watchdog reset, FC boots again; the page keeps drawing, worst frame gap 9.4 ms |
| Exception in flight | `TypeError … crash.ts:7:10`, line marked in the editor, FC back after 0.75 s and armed again |
| Threads | 5 after start, 5 after 13 flashes, two hanging programs and 6 workspace changes |
| Lock step with the firmware thread | 2.8 µs per tick shared, 34 µs posted |
| Step tests with template 02 on all presets | 36 of 36 "good", rise 0.24 to 0.50 s |
| Template 05 in 24 random box cities | 24 of 24 parcels delivered and home again; 23 landed within 5 m |
| Hexacopter with any single motor dead (template 03) | tilt 5 to 9°, no height lost |

Adversarial review, all fixed at the root:

1. A broken arm left its ESC in the air, and that ESC still fed another motor. Physics and picture now lose both.
2. A breaking propeller absorbed the whole impact, so a heavy drone hitting the ground sideways at 40 m/s lost one blade.
   Contacts are now limited by the strength of the part, and arms by the sum of their contacts.
3. A brown-out during a motor test restarted the motors for ever. Every restart of the FC ends the test.
4. Sticks held during a flash or a change of stand stayed active in the simulation.
5. A program with a variable called `exports` did not start; `return` outside a function or a double declaration only
   failed at boot. Programs are now compiled as modules.
6. NaN from the page (stand handle, sticks, time scale) and in every state variable of the drone is contained.
7. The FC armed by itself after a flash with the arm switch on. It now insists on off and on again.
8. Step tests with autonomy programs gave meaningless verdicts. They are refused with an explanation.

## Phase 5

Seeded city with moving traffic, sky and weather, cameras, FPV goggles with OSD, keyboard, touch and gamepad control, faults,
delivery zones, and a 60 s time line with replay and slow motion.

| Check | Result |
| --- | --- |
| `npx vitest run` | 595/595 in 28 files, 38 s |
| Draw calls, 1440 × 860, production build | 51 chase, 46 FPV, 76 split; worst case 121 (split, rain, LiDAR drone in pieces) |
| Flight of 80 s, split screen | 500 records per second exactly, 154 to 165 fps, heap 37 to 73 MB without growth, 8 frames over 20 ms, worst 42 ms |
| Template 05 in 4 cities, all delivery zones | 20 of 20 delivered, within 1.01 m, never closer than 6.9 m to an obstacle |
| 12 quick workspace switches, 4 new cities | 5 threads before and after, GPU memory constant |
| Replay at 0.05× | 25 records per second, as it should be |

Adversarial review, all fixed at the root:

1. The first visit blocked the page for 7.7 s while shaders compiled. They now compile in the background.
2. The FPV picture was still there after a total power loss. The video link now needs power.
3. Force arrows and trails were drawn into the camera picture. The goggles show only what the camera sees.
4. The flight timer of the OSD restarted with every change of camera. It counts from the arming mark in the record.
5. Paths crossed ponds and tree crowns touched buildings in some seeds (15 of 42 city tests failed at first).
6. Losing focus with a key held kept the stick deflected. All inputs are released.

## Phase 6

Blackbox drawer (setpoint and actual attitude, motor commands, battery, ESC heat, `api.plot()` channels, serial console, CSV
export), scrubbing from the charts, the Playwright suite, README and the final audit of the whole code base.

| Check | Result |
| --- | --- |
| `npm run verify` (types, lint, unit tests, build, Playwright) | exit code 0: 613/613 unit tests in 30 files, 5/5 browser tests in 1.6 min |
| Flight of 70 s, split screen, every chart open over 60 s | 158 to 165 fps, 82 to 85 draw calls, heap without growth |
| CSV of 60 s | 82 columns for the quad; 15.4 MB in 0.55 s for the hexacopter, page held for about 0.32 s |
| Six rounds of workspaces and new cities | GPU memory constant from the second round, no thread left behind |
| Build served without isolation headers | flies at 500 records per second, 0 console problems |
| Search for `any`, `TODO`, stubs, network calls, physics packages | none |

Adversarial review, all fixed at the root:

1. The simulation overwrote the oldest records while charts and CSV read them. A margin of 100 records is left alone.
2. Charts showed angles in the wrong unit; a chart without data had an infinite axis. Unit tests found both.
3. A copied or renamed program got the wrong throttle spring, because it was guessed from the file name. It now follows the code.
4. `api.plot('x', 1e300)` became infinite in the 32-bit record and took the axis of the chart with it. Such numbers are limited
   where the program hands them over.
5. A step test with broken numbers sent NaN to the sticks. It is contained like every other command.
6. The examples of the README are compiled and flown by a unit test, so they cannot go stale.

Open, known and documented:

* A program that allocates memory without end can exhaust the browser tab before the watchdog acts.
* Promises in firmware do not settle while memory is shared.
* Template 03 keeps driving the motors upside down after a failure that no controller survives.
* The build contains the TypeScript worker of Monaco twice (6.9 MB each); only one is loaded.

## Windows app

`desktop/` packages the web build with Electron 45.8.2 as an installer and as a portable file. Checked on the packaged
program, not on a development run:

| Check | Result |
| --- | --- |
| End-to-end tests on `win-unpacked/AEROFORGE-3D.exe` | 5/5, no console errors |
| Shared memory (`crossOriginIsolated`) | on |
| Access to Node from the page | none |
| `fetch`, WebSocket, pop-up and navigation to another address, `file://` | all blocked |
| First picture after the start | about 2 s; portable about 12 s, because it unpacks itself |
| Page crash | dialog appears, *Restart* brings the studio back |
| Second start of the program while it runs | leaves again |
| Drone after closing and opening | kept |
| Installer | installs in 16 s with both shortcuts, the installed program runs, uninstalling removes program and shortcuts |

Not checked: another computer, a computer without a separate graphics card, the SmartScreen warning itself.

## 1.0.1: keys and Vietnamese

* **Keys.** *W A S D* move the drone, *Q* climbs, *E* sinks, *← →* turn it and *T* arms or disarms (that was *Q*).
* **Language.** The interface speaks English and Vietnamese; the choice is in the header and is kept. The English text is the key
  (`src/i18n/index.ts`), so a text without a translation does not compile. Firmware, compiler messages, product names and the
  names a program gives its charts stay English.
* Every workspace and panel was looked at in Vietnamese at 1280 × 720 and 760 × 900, and searched for untranslated and cut-off text.
