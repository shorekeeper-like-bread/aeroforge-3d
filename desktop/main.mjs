// The Windows shell of AEROFORGE-3D: one window that shows the built web app from the package, without a network.
import { BrowserWindow, Menu, app, dialog, protocol, session } from 'electron';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, 'dist');
/** A fixed address: programs, builds and settings are stored under it. */
const ORIGIN = 'app://studio';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.json': 'application/json',
};

const HEADERS = {
  // The simulation and the firmware share memory, which needs an isolated page.
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  // Firmware is compiled from text in its worker, hence unsafe-eval. esbuild starts its worker
  // from a blob, which inherits this policy. The other workers get it with their file: nothing reaches another host.
  'Content-Security-Policy': [
    "default-src 'none'", "script-src 'self' 'unsafe-eval'", "worker-src 'self' blob:", "connect-src 'self'", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:", "font-src 'self' data:", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
  ].join('; '),
};

/** @param {Request} request */
const serve = async (request) => {
  const url = new URL(request.url);
  const file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
  if (url.host !== 'studio') return new Response(null, { status: 404 });
  if (!file.startsWith(ROOT + path.sep)) return new Response(null, { status: 403 });
  try {
    return new Response(await readFile(file), { headers: { ...HEADERS, 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' } });
  } catch {
    return new Response(null, { status: 404 });
  }
};

/** @param {Electron.WebContents} contents */
const confine = (contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const stay = (event) => {
    if (!event.url.startsWith(`${ORIGIN}/`)) event.preventDefault();
  };
  contents.on('will-navigate', stay);
  contents.on('will-frame-navigate', stay);
  contents.on('will-redirect', stay);
  contents.on('will-attach-webview', (event) => event.preventDefault());
};

const CRASH = {
  en: {
    message: 'The studio stopped working', buttons: ['Restart', 'Quit'],
    detail: 'Reason: {reason}. Your drone and your programs are saved. If this happened right after flashing a program, it probably used up the memory.',
  },
  vi: {
    message: 'Ứng dụng đã ngừng hoạt động', buttons: ['Khởi động lại', 'Thoát'],
    detail: 'Lý do: {reason}. Drone và chương trình của bạn đã được lưu. Nếu việc này xảy ra ngay sau khi nạp chương trình, có lẽ chương trình đó đã dùng hết bộ nhớ.',
  },
};

/** @type {BrowserWindow | null} */
let window = null;

const open = () => {
  window = new BrowserWindow({
    width: 1440, height: 900, minWidth: 960, minHeight: 600, show: false, backgroundColor: '#0e1113', title: 'AEROFORGE-3D',
    webPreferences: { nodeIntegration: false, nodeIntegrationInWorker: false, contextIsolation: true, sandbox: true, webSecurity: true, spellcheck: false },
  });
  const { webContents } = window;
  window.once('ready-to-show', () => {
    window?.maximize();
    window?.show();
  });
  window.on('closed', () => {
    window = null;
  });
  // Without a menu these keys would do nothing.
  webContents.on('before-input-event', (event, key) => {
    if (key.type !== 'keyDown' || key.isAutoRepeat) return;
    if (key.key === 'F11') window?.setFullScreen(!window.isFullScreen());
    else if (key.control && !key.shift && !key.alt && key.key.toLowerCase() === 'r') webContents.reload();
    else return;
    event.preventDefault();
  });
  // The page cannot be asked any more once it is gone.
  /** @type {'en' | 'vi'} */
  let language = 'en';
  webContents.on('did-finish-load', async () => {
    language = (await webContents.executeJavaScript('document.documentElement.lang')) === 'vi' ? 'vi' : 'en';
  });
  // A program that eats all memory takes the page with it. In a browser one would reload the tab.
  webContents.on('render-process-gone', async (_, { reason }) => {
    if (reason === 'clean-exit' || !window) return;
    const { message, buttons, detail } = CRASH[language];
    const { response } = await dialog.showMessageBox(window, { type: 'error', title: 'AEROFORGE-3D', message, buttons, detail: detail.replace('{reason}', reason), defaultId: 0, cancelId: 1, noLink: true });
    if (response === 0) webContents.reload();
    else app.quit();
  });
  void window.loadURL(`${ORIGIN}/`);
};

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }]);
// Laptops with two graphics chips: use the fast one.
app.commandLine.appendSwitch('force_high_performance_gpu');
app.setAppUserModelId('aeroforge3d.desktop');
Menu.setApplicationMenu(null);

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('web-contents-created', (_, contents) => confine(contents));
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    const own = session.defaultSession;
    own.protocol.handle('app', serve);
    // Second line of defence behind the policy: no request leaves the computer, whoever makes it.
    own.webRequest.onBeforeRequest((details, done) => done({ cancel: !/^(app|blob|data|devtools|chrome-extension):/.test(details.url) }));
    const allowed = new Set(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
    own.setPermissionRequestHandler((_, permission, done) => done(allowed.has(permission)));
    own.setPermissionCheckHandler((_, permission) => allowed.has(permission));
    open();
  });
} else app.quit();
