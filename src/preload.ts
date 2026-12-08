import { contextBridge, ipcRenderer } from "electron";
import type { PayrollApi, UpdateStatus } from "./schema";

const api: PayrollApi = {
  employees: () => ipcRenderer.invoke("employees"),
  saveEmployee: (employee) => ipcRenderer.invoke("saveEmployee", employee),
  preview: (period) => ipcRenderer.invoke("preview", period),
  approve: (period, revision) => ipcRenderer.invoke("approve", period, revision),
  history: () => ipcRenderer.invoke("history"),
  version: () => ipcRenderer.invoke("version"),
  theme: (theme) => ipcRenderer.invoke("theme", theme),
  checkUpdate: () => ipcRenderer.invoke("checkUpdate"),
  updateStatus: () => ipcRenderer.invoke("updateStatus"),
  onUpdate: (listener) => {
    const receive = (_event: unknown, status: UpdateStatus) => listener(status);
    ipcRenderer.on("update-status", receive);
    return () => { ipcRenderer.removeListener("update-status", receive); };
  },
  downloadUpdate: () => ipcRenderer.invoke("downloadUpdate"),
  restartUpdate: () => ipcRenderer.invoke("restartUpdate"),
  setEditorOpen: (open) => ipcRenderer.invoke("setEditorOpen", open),
};
contextBridge.exposeInMainWorld("payroll", api);
