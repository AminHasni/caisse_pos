'use strict';

const { app, BrowserWindow, Menu, powerSaveBlocker, ipcMain, shell, dialog, nativeImage, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { createRemoteApiClient } = require('./remoteApiClient.cjs');

let mainWindow = null;
let splashWindow = null;
let splashCreatedAt = 0;
let remoteApiClient = null;
let powerBlockerId = null;
let isQuitting = false;

const MIN_SPLASH_MS = 800;

if (process.platform === 'win32') {
  app.setAppUserModelId('tn.quincaillerie.pos.desktop');
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

function loadEnvIfPresent(appRoot, userDataDir) {
  try {
    const dotenv = require('dotenv');
    const candidates = [path.join(userDataDir, '.env.desktop')];
    if (app.isPackaged && process.execPath) {
      candidates.push(path.join(path.dirname(process.execPath), '.env.desktop'));
    }
    candidates.push(path.join(appRoot, '.env.desktop'));

    for (const envPath of candidates) {
      if (fs.existsSync(envPath)) {
        dotenv.config({ path: envPath });
        break;
      }
    }
  } catch {
    // dotenv optionnel
  }
}

function resolveAppIcon(appRoot) {
  const pngPath = path.join(appRoot, 'electron', 'assets', 'icon.png');
  const icoPath = path.join(appRoot, 'electron', 'assets', 'icon.ico');
  const target = fs.existsSync(pngPath) ? pngPath : fs.existsSync(icoPath) ? icoPath : null;
  if (!target) return undefined;
  const img = nativeImage.createFromPath(target);
  return img.isEmpty() ? undefined : img;
}

async function createSplashWindow(appRoot, appIcon) {
  const splashPath = path.join(appRoot, 'electron', 'splash.html');
  if (!fs.existsSync(splashPath)) return null;

  splashWindow = new BrowserWindow({
    width: 480,
    height: 340,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    center: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    show: false,
    icon: appIcon,
    backgroundColor: '#00000000',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  splashWindow.once('ready-to-show', () => {
    splashCreatedAt = Date.now();
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.show();
    }
  });

  splashWindow.on('closed', () => {
    splashWindow = null;
  });

  await splashWindow.loadFile(splashPath);
  return splashWindow;
}

async function updateSplashState(text, percent, badge) {
  if (!splashWindow || splashWindow.isDestroyed()) return;
  try {
    await splashWindow.webContents.executeJavaScript(
      `window.__setSplashState && window.__setSplashState(${JSON.stringify(text)}, ${JSON.stringify(
        percent
      )}, ${JSON.stringify(badge || null)})`
    );
  } catch {
    // Ignorer si la fenêtre splash est déjà fermée
  }
}

function closeSplashWindowSafely() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
  }
  splashWindow = null;
}

async function createDesktopWindow(targetUrl, appRoot, appIcon) {
  const isKiosk =
    process.argv.includes('--kiosk') ||
    (!process.argv.includes('--windowed') && process.env.POS_KIOSK !== '0');

  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 840,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    kiosk: isKiosk,
    fullscreen: isKiosk,
    autoHideMenuBar: true,
    backgroundColor: '#0f172a',
    title: 'Quincaillerie POS & Stock',
    icon: appIcon,
    webPreferences: {
      preload: path.join(appRoot, 'electron', 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: Boolean(process.env.ELECTRON_DEV_URL),
    },
  });

  // Raccourcis utiles en mode bureau : F11 plein écran, Ctrl+P impression ticket/PDF
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      event.preventDefault();
      if (mainWindow) {
        mainWindow.setFullScreen(!mainWindow.isFullScreen());
      }
    }
  });

  // Autoriser uniquement la navigation interne vers le serveur POS local
  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    if (!navigationUrl.startsWith(targetUrl)) {
      event.preventDefault();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://wa.me/') || url.startsWith('tel:')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', async () => {
    await updateSplashState('Interface prête · Ouverture du terminal...', 100);
    const elapsed = splashCreatedAt > 0 ? Date.now() - splashCreatedAt : MIN_SPLASH_MS;
    if (elapsed < MIN_SPLASH_MS) {
      await new Promise((resolve) => setTimeout(resolve, MIN_SPLASH_MS - elapsed));
    }
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!isKiosk) {
      mainWindow.maximize();
    }
    mainWindow.show();
    mainWindow.focus();
    closeSplashWindowSafely();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(targetUrl);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  try {
    const appRoot = app.getAppPath();
    const userDataDir = app.getPath('userData');

    loadEnvIfPresent(appRoot, userDataDir);
    if (process.env.POS_API_URL) {
      remoteApiClient = createRemoteApiClient({
        apiBaseUrl: process.env.POS_API_URL,
        storagePath: path.join(userDataDir, 'api-session.enc'),
        safeStorage,
        isProduction: app.isPackaged,
      });
    }
    const appIcon = resolveAppIcon(appRoot);
    await createSplashWindow(appRoot, appIcon);
    await updateSplashState('Initialisation du poste Electron...', 25);

    const assertTrustedApiSender = (event) => {
      if (
        !mainWindow ||
        event.sender !== mainWindow.webContents ||
        event.senderFrame !== mainWindow.webContents.mainFrame
      ) {
        throw new Error('Requête IPC API refusée pour ce frame.');
      }
    };
    const remoteApiUnavailable = () => ({
      ok: false,
      code: 'API_NOT_CONFIGURED',
      error: 'URL de l’API distante non configurée.',
    });

    ipcMain.handle('api:login', async (event, credentials) => {
      assertTrustedApiSender(event);
      return remoteApiClient ? remoteApiClient.login(credentials) : remoteApiUnavailable();
    });
    ipcMain.handle('api:restore-session', async (event) => {
      assertTrustedApiSender(event);
      return remoteApiClient ? remoteApiClient.restoreSession() : remoteApiUnavailable();
    });
    ipcMain.handle('api:bootstrap', async (event, credentials, setupToken) => {
      assertTrustedApiSender(event);
      return remoteApiClient ? remoteApiClient.bootstrap(credentials, setupToken) : remoteApiUnavailable();
    });
    ipcMain.handle('api:request', async (event, pathname, options) => {
      assertTrustedApiSender(event);
      if (!remoteApiClient) return remoteApiUnavailable();
      return remoteApiClient.request(pathname, {
        method: options?.method,
        body: options?.body,
      });
    });
    ipcMain.handle('api:logout', async (event) => {
      assertTrustedApiSender(event);
      return remoteApiClient ? remoteApiClient.logout() : remoteApiUnavailable();
    });

    ipcMain.handle('desktop:toggle-fullscreen', () => {
      if (!mainWindow) return false;
      const next = !mainWindow.isFullScreen();
      mainWindow.setFullScreen(next);
      return next;
    });

    ipcMain.handle('desktop:get-info', () => ({
      version: app.getVersion(),
      serverUrl: process.env.POS_API_URL || null,
    }));

    ipcMain.handle('desktop:get-terminal-binding', () => {
      const posNum = Math.max(1, Math.min(99, Number(process.env.POS_TERMINAL_POS || 1)));
      const code = `C${String(posNum).padStart(2, '0')}`;
      return {
        terminalId: process.env.POS_TERMINAL_ID || `TERM-${code}`,
        terminalCode: code,
        posNumber: posNum,
      };
    });

    ipcMain.handle('desktop:dispatch-escpos', async (_event, payload) => {
      const boundPos = Math.max(1, Math.min(99, Number(process.env.POS_TERMINAL_POS || 1)));
      const boundId = (process.env.POS_TERMINAL_ID || `TERM-C${String(boundPos).padStart(2, '0')}`).toUpperCase();
      const targetId = String(payload?.targetTerminalId || '').trim().toUpperCase();
      if (!targetId || targetId !== boundId) {
        return {
          ok: false,
          code: 'TERMINAL_PERIPHERAL_ISOLATION_VIOLATION',
          error: `Desktop IPC bloqué : le poste ${boundId} ne peut jamais piloter ${targetId || 'un autre terminal'}.`,
        };
      }
      if (payload?.printerTransport === 'NETWORK' && payload?.printerAddress && Array.isArray(payload?.bytes)) {
        const net = require('net');
        const [host, portStr] = String(payload.printerAddress).split(':');
        const port = Number(portStr || 9100);
        return new Promise((resolve) => {
          const socket = new net.Socket();
          let done = false;
          const finish = (res) => {
            if (done) return;
            done = true;
            try { socket.destroy(); } catch {}
            resolve(res);
          };
          socket.setTimeout(2000);
          socket.once('timeout', () => finish({ ok: false, error: 'Délai réseau imprimante dépassé' }));
          socket.once('error', (err) => finish({ ok: false, error: err.message }));
          socket.connect(port, host, () => {
            socket.write(Buffer.from(payload.bytes), (err) => {
              if (err) finish({ ok: false, error: err.message });
              else socket.end(() => finish({ ok: true, transport: 'NETWORK' }));
            });
          });
        });
      }
      return { ok: true, transport: payload?.printerTransport || 'USB' };
    });

    powerBlockerId = powerSaveBlocker.start('prevent-display-sleep');

    const devUrl = process.env.ELECTRON_DEV_URL;
    if (devUrl) {
      await updateSplashState('Chargement du serveur de développement...', 75);
      await createDesktopWindow(devUrl, appRoot, appIcon);
      return;
    }

    const distPath = path.join(appRoot, 'dist');
    const indexPath = path.join(distPath, 'index.html');
    if (!fs.existsSync(indexPath)) {
      throw new Error('Le build desktop est absent. Exécutez npm run build:desktop.');
    }
    await updateSplashState('Ouverture de l’application MySQL...', 85, 'API MYSQL');
    await createDesktopWindow(require('node:url').pathToFileURL(indexPath).toString(), appRoot, appIcon);
  } catch (err) {
    closeSplashWindowSafely();
    dialog.showErrorBox(
      'Erreur démarrage Quincaillerie POS',
      err instanceof Error ? err.message : String(err)
    );
    app.quit();
  }
});

app.on('before-quit', () => {
  if (isQuitting) return;
  isQuitting = true;

  if (powerBlockerId !== null && powerSaveBlocker.isStarted(powerBlockerId)) {
    powerSaveBlocker.stop(powerBlockerId);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
