const {app, BrowserWindow, shell} = require('electron');
const path = require('path');
const fs = require('fs');

const APP_URL = process.env.RS_TIMESHEET_URL || 'https://rs-timesheet-paper.pages.dev';
const LOCAL_INDEX = path.resolve(__dirname, '../dist/index.html');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 960,
    minHeight: 620,
    title: 'RS Timesheet Paper',
    backgroundColor: '#0f172a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({url}) => {
    shell.openExternal(url);
    return {action: 'deny'};
  });

  mainWindow.webContents.on('did-fail-load', () => {
    if (fs.existsSync(LOCAL_INDEX)) {
      mainWindow.loadFile(LOCAL_INDEX);
    }
  });

  if (process.env.RS_TIMESHEET_LOCAL === '1' && fs.existsSync(LOCAL_INDEX)) {
    mainWindow.loadFile(LOCAL_INDEX);
  } else if (APP_URL && !process.env.RS_TIMESHEET_LOCAL) {
    mainWindow.loadURL(APP_URL).catch(() => {
      if (fs.existsSync(LOCAL_INDEX)) {
        mainWindow.loadFile(LOCAL_INDEX);
      }
    });
  } else if (fs.existsSync(LOCAL_INDEX)) {
    mainWindow.loadFile(LOCAL_INDEX);
  }
}

app.whenReady().then(() => {
  createWindow();

  if (app.isPackaged) {
    try {
      const {autoUpdater} = require('electron-updater');
      autoUpdater.checkForUpdatesAndNotify();
    } catch {
      // Skip when publish feed is not configured
    }
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
