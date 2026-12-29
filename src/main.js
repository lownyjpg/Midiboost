const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("path");
const fs = require("fs");

function createWindow() {
  const win = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 900,
    minHeight: 650,
    center: true,
    backgroundColor: "#111214",
    title: "MidiBoost",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.loadFile(path.join(__dirname, "../index.html"));
}

ipcMain.handle("soundfont:load", async () => {
  const soundfontPath = path.join(__dirname, "../FluidR3Mono_GM.sf3");
  const soundfont = fs.readFileSync(soundfontPath);
  return Uint8Array.from(soundfont).buffer;
});

ipcMain.handle("midi:save", async (_event, bytes) => {
  if (!Array.isArray(bytes) || bytes.length === 0) {
    return { success: false, message: "No hay datos MIDI para exportar." };
  }

  const result = await dialog.showSaveDialog({
    title: "Exportar archivo MIDI",
    defaultPath: "MidiBoost.mid",
    filters: [{ name: "MIDI file", extensions: ["mid"] }]
  });

  if (result.canceled || !result.filePath) return { canceled: true };

  try {
    fs.writeFileSync(result.filePath, Buffer.from(bytes));
    return { success: true };
  } catch (error) {
    return { success: false, message: error.message };
  }
});

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
