# AEROFORGE-3D for Windows

The web app in a window of its own: no browser, no Node, no network. Electron is used because it carries the same Chromium
engine that the tests run in. This folder has its own `package.json`, so the web build and its CI do not download Electron.

## Build

From the root of the repository:

```sh
npm install                      # once
npm install --prefix desktop     # once
npm run desktop                  # builds the web app and packages it
```

The results are in `desktop/release/` (not in git):

| File | What it is |
| --- | --- |
| `AEROFORGE-3D-Setup-<version>.exe` | installer for the current user, no administrator needed; shortcuts on the desktop and in the Start menu |
| `AEROFORGE-3D-Portable-<version>.exe` | one file, runs without an installation; unpacks itself at every start |
| `win-unpacked/AEROFORGE-3D.exe` | the program as both of them contain it |

The files are not signed. Windows SmartScreen may warn at the first start: *More info*, then *Run anyway*.

## Test the packaged program

```sh
npm run desktop:test
```

runs the browser tests of `tests/e2e` against `win-unpacked/AEROFORGE-3D.exe`, with an empty profile that is deleted afterwards.

## How it works

* `main.mjs` serves the files of `dist/` as `app://studio/`, with the headers that shared memory needs. `file://` cannot send them.
* The page has no access to Node: `sandbox`, `contextIsolation`, no `nodeIntegration`, no preload script.
* Firmware is code from anywhere. Besides the sealed worker it runs in, a content policy and a request filter stop every request
  that does not go to the package. Links and pop-ups to other addresses are refused.
* Drones, programs and settings are kept in `%APPDATA%\AEROFORGE-3D`. They are separate from those of the browser version; use the
  save and open buttons to move a drone. Uninstalling keeps them.
* `F11` full screen, `Ctrl+R` restart the page.
* `node icon.mjs` draws `build/icon.ico` again from `public/favicon.svg`.
