const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("midiBoost", {
  appName: "MidiBoost",
  version: "0.1.0",
  loadSoundfont: () => ipcRenderer.invoke("soundfont:load"),
  saveMidi: (bytes) => ipcRenderer.invoke("midi:save", bytes)
});
