const { app, BrowserWindow, dialog } = require("electron");
const path = require("path");
const crypto = require("crypto");

process.env.PORT = "3000";
process.env.JWT_SECRET ||= crypto.randomBytes(48).toString("hex");
process.env.OWNER_EMAIL ||= "uzair.mukabir@gmail.com";
process.env.OWNER_SETUP_KEY ||= crypto.randomBytes(32).toString("hex");

let win;
function startServer() {
  require("./server.js");
}
async function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 800, minHeight: 600,
    backgroundColor: "#060b1b",
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  win.removeMenu();
  try {
    await win.loadURL("http://127.0.0.1:3000");
  } catch (error) {
    dialog.showErrorBox("REALITY SHIFT", "The game server could not start. Please restart the app.");
    app.quit();
  }
}
app.whenReady().then(() => {
  startServer();
  setTimeout(createWindow, 900);
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
