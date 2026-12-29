const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("midiBoost", {
  appName: "MidiBoost",
  version: "0.1.0"
});
