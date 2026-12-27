const { app, BrowserWindow, dialog } = require("electron");
const http = require("http");
const fs = require("fs");
const path = require("path");

const publicDir = path.join(__dirname, "public");
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2"
};

let win;
let staticServer;

function startStaticServer() {
  return new Promise((resolve, reject) => {
    staticServer = http.createServer((req, res) => {
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { "Allow": "GET, HEAD" });
        return res.end("Method not allowed");
      }

      let pathname;
      try {
        pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
      } catch {
        res.writeHead(400);
        return res.end("Bad request");
      }

      const relativePath = pathname === "/" ? "index.html" : (pathname.startsWith("/") ? pathname.slice(1) : pathname);
      const filePath = path.resolve(publicDir, relativePath);
      if (filePath !== publicDir && !filePath.startsWith(publicDir + path.sep)) {
        res.writeHead(403);
        return res.end("Forbidden");
      }

      fs.stat(filePath, (error, stats) => {
        if (error || !stats.isFile()) {
          res.writeHead(404);
          return res.end("Not found");
        }

        res.writeHead(200, {
          "Content-Type": mimeTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream",
          "Cache-Control": "no-store"
        });

        if (req.method === "HEAD") return res.end();
        const stream = fs.createReadStream(filePath);
        stream.on("error", () => {
          if (!res.headersSent) res.writeHead(500);
          res.end("File read failed");
        });
        stream.pipe(res);
      });
    });

    staticServer.once("error", reject);
    staticServer.listen(0, "127.0.0.1", () => {
      resolve(staticServer.address().port);
    });
  });
}

async function createWindow(port) {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: "#060b1b",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.removeMenu();
  try {
    await win.loadURL(`http://127.0.0.1:${port}/`);
  } catch (error) {
    dialog.showErrorBox(
      "REALITY SHIFT",
      "The game screen could not be opened. Please restart the app."
    );
    app.quit();
  }
}

app.whenReady().then(async () => {
  try {
    const port = await startStaticServer();
    await createWindow(port);
  } catch (error) {
    dialog.showErrorBox(
      "REALITY SHIFT",
      "The game could not start its local screen server. Please restart the app."
    );
    app.quit();
  }
});

app.on("before-quit", () => {
  if (staticServer) staticServer.close();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
