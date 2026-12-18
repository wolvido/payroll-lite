import { contextBridge, ipcRenderer } from "electron";
import type { PayrollApi, UpdateStatus } from "./schema";

const api: PayrollApi = {
  employees: () => ipcRenderer.invoke("employees"),
  saveEmployee: (employee) => ipcRenderer.invoke("saveEmployee", employee),
  preview: (period, attendance) => ipcRenderer.invoke("preview", period, attendance),
  approve: (period, revision, attendance, payslipInfo) => ipcRenderer.invoke("approve", period, revision, attendance, payslipInfo),
  history: () => ipcRenderer.invoke("history"),
  companyName: () => ipcRenderer.invoke("companyName"),
  saveCompanyName: (name) => ipcRenderer.invoke("saveCompanyName", name),
  deleteRun: (period, approvedAt, revision) => ipcRenderer.invoke("deleteRun", period, approvedAt, revision),
  savePayslipInfo: (period, approvedAt, revision, employeeId, info) =>
    ipcRenderer.invoke("savePayslipInfo", period, approvedAt, revision, employeeId, info),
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
  savePayslipPdf: () => ipcRenderer.invoke("savePayslipPdf"),
};
contextBridge.exposeInMainWorld("payroll", api);
