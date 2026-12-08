const {contextBridge} = require('electron');

contextBridge.exposeInMainWorld('shiftlogDesktop', {
  isElectron: true,
  platform: process.platform,
});
