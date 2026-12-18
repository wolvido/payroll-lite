import { app, BrowserWindow, dialog, ipcMain, net, protocol } from "electron";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { createPayroll } from "./payroll";
import { themes, type Theme } from "./schema";
import { createUpdateController } from "./desktop-updates";

app.setName("Payroll Lite");
const entry = "payroll-lite://app/index.html";
const assets = new Set(["/index.html", "/renderer.js", "/renderer.css", "/logo.svg"]);
protocol.registerSchemesAsPrivileged([{ scheme: "payroll-lite", privileges: { standard: true, secure: true } }]);
let window: BrowserWindow | null = null;

app.whenReady().then(() => {
  const profile = app.getPath("userData");
  const db = new DatabaseSync(join(profile, "payroll-lite.sqlite"));
  const payroll = createPayroll(db);
  const updates = createUpdateController(profile, (status) => window?.webContents.send("update-status", status));
  let editorOpen = false;
  app.on("will-quit", () => db.close());

  protocol.handle("payroll-lite", (request) => {
    const url = new URL(request.url);
    if (url.hostname !== "app" || !assets.has(url.pathname)) return new Response(null, { status: 404 });
    return net.fetch(pathToFileURL(join(__dirname, url.pathname.slice(1))).href);
  });

  function handle<Args extends unknown[], Result>(name: string, fn: (...args: Args) => Result) {
    ipcMain.handle(name, (event, ...args: Args) => {
      if (event.sender !== window?.webContents || event.senderFrame !== event.sender.mainFrame ||
          event.senderFrame?.url !== entry) throw new Error("Untrusted window.");
      return fn(...args);
    });
  }
  handle("employees", payroll.employees);
  handle("saveEmployee", payroll.saveEmployee);
  handle("preview", payroll.preview);
  handle("approve", payroll.approve);
  handle("history", payroll.history);
  handle("companyName", payroll.companyName);
  handle("saveCompanyName", payroll.saveCompanyName);
  handle("deleteRun", payroll.deleteRun);
  handle("savePayslipInfo", payroll.savePayslipInfo);
  handle("version", () => app.getVersion());
  handle("checkUpdate", updates.check);
  handle("updateStatus", updates.get);
  handle("downloadUpdate", updates.openInstaller);
  handle("restartUpdate", () => updates.restart(() => !editorOpen));
  handle("setEditorOpen", (open: unknown) => { editorOpen = open === true; });
  handle("savePayslipPdf", async () => {
    const current = window;
    if (!current) return false;
    const { canceled, filePath } = await dialog.showSaveDialog(current, {
      title: "Save payslip", defaultPath: "Payslip.pdf", filters: [{ name: "PDF", extensions: ["pdf"] }],
    });
    if (canceled || !filePath) return false;
    const pdf = await current.webContents.printToPDF({ pageSize: "A5", landscape: true, printBackground: true, preferCSSPageSize: true });
    await writeFile(filePath, pdf);
    return true;
  });
  handle("theme", (value: unknown) => {
    if (!themes.includes(value as Theme)) throw new Error("Unknown theme.");
    if (process.platform !== "darwin") window?.setTitleBarOverlay({
      color: value === "dark" ? "#1b1424" : value === "white-brown" ? "#ffffff" : "#fbf9f6",
      symbolColor: value === "dark" ? "#e4d6f5" : value === "white-brown" ? "#543522" : "#32263f",
      height: 59,
    });
  });

  window = new BrowserWindow({
    title: "Payroll Lite", width: 1200, height: 820, minWidth: 700, minHeight: 560,
    backgroundColor: "#fbf9f6", icon: join(__dirname, "payroll-lite.ico"),
    titleBarStyle: "hidden", titleBarOverlay: { color: "#fbf9f6", symbolColor: "#32263f", height: 59 },
    autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, "preload.cjs"), sandbox: true, contextIsolation: true },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.on("closed", () => { window = null; });
  void window.loadURL(entry);
  if (updates.canInstall) setTimeout(() => void updates.checkAutomatically(), 7000).unref();
});
app.on("window-all-closed", () => app.quit());
