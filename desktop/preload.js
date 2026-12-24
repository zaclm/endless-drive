/** The few things the game can ask of the program around it. */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  quit: () => ipcRenderer.send('quit'),
  fullscreen: (on) => ipcRenderer.send('fullscreen', on === true),
  onFullscreen: (tell) => { ipcRenderer.on('fullscreen', (_event, on) => tell(on)); },
});
