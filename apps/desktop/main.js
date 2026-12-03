const { app, BrowserWindow } = require("electron");
const http = require("http");
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "../..");
const mime = { ".html":"text/html; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".css":"text/css; charset=utf-8", ".png":"image/png", ".svg":"image/svg+xml", ".ico":"image/x-icon", ".json":"application/json" };
let server;
function startLocalServer() {
  return new Promise(resolve => {
    server = http.createServer((req, res) => {
      const pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
      const requested = pathname === "/" ? "/index.html" : pathname;
      const file = path.resolve(root, "." + requested);
      if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end("Forbidden"); }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); return res.end("Not found"); }
        res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream", "Cache-Control":"no-store" });
        res.end(data);
      });
    });
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}
async function createWindow() {
  const port = await startLocalServer();
  const win = new BrowserWindow({ width: 1440, height: 900, minWidth: 900, minHeight: 620, backgroundColor: "#101014", autoHideMenuBar: true, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  await win.loadURL("http://127.0.0.1:" + port);
}
app.whenReady().then(createWindow);
app.on("window-all-closed", () => { if (server) server.close(); if (process.platform !== "darwin") app.quit(); });
app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
