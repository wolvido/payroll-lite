import { createHash, verify } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { app, shell } from "electron";
import { autoUpdater } from "electron-updater";
import type { UpdateStatus } from "./schema";
import { checkForUpdates, installerUrl, loadSignedUpdate } from "./updates";
import { recordUpdateCheck } from "./update-check-day";

export function createUpdateController(profile: string, publish: (state: UpdateStatus) => void) {
  const canInstall = process.platform === "win32" && app.isPackaged &&
    existsSync(join(process.resourcesPath, "app-update.yml")) &&
    existsSync(join(dirname(process.execPath), "Uninstall Payroll Lite.exe"));
  let state: UpdateStatus | null = null;
  let checking: Promise<UpdateStatus | null> | undefined;
  const checkDatePath = join(profile, "update-check-day");
  let packageReady: { path: string; sha512: string } | undefined;

  // Only a requested restart can install a verified package.
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.autoRunAppAfterInstall = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.disableWebInstaller = true;
  autoUpdater.on("error", () => undefined);

  function set(next: UpdateStatus) {
    state = next;
    publish(state);
    return next;
  }

  async function matchesFile(path: string, sha512: string) {
    const hash = createHash("sha512");
    for await (const data of createReadStream(path)) hash.update(data);
    return hash.digest("base64") === sha512;
  }

  async function check() {
    set({ status: "checking" });
    const release = await checkForUpdates(app.getVersion());
    if (release.status !== "available" || !canInstall) return set(release);

    const manifest = await loadSignedUpdate(release.version);
    const key = await readFile(join(__dirname, "update-public.pem"));
    const { signature, version, file, sha512 } = manifest;
    if (!verify(null, Buffer.from(JSON.stringify({ version, file, sha512 })), key, Buffer.from(signature, "base64"))) {
      throw new Error("Payroll Lite couldn’t verify the update’s release signature.");
    }

    const update = await autoUpdater.checkForUpdates();
    const expected = installerUrl(version);
    const assets = update?.updateInfo.files;
    if (!update?.isUpdateAvailable || update.updateInfo.version !== version || assets?.length !== 1 ||
        assets[0].sha512 !== sha512 || (assets[0].url !== file && assets[0].url !== expected)) {
      throw new Error("The GitHub installer doesn’t match the signed update. Try again later.");
    }

    set({ status: "downloading", version, percent: 0 });
    const onProgress = ({ percent }: { percent: number }) => {
      const progress = Math.min(100, Math.max(0, Math.floor(percent)));
      if (state?.status === "downloading" && progress !== state.percent) {
        set({ status: "downloading", version, percent: progress });
      }
    };
    autoUpdater.on("download-progress", onProgress);
    let paths: string[];
    try {
      paths = await autoUpdater.downloadUpdate();
    } finally {
      autoUpdater.removeListener("download-progress", onProgress);
    }
    if (paths.length !== 1 || !await matchesFile(paths[0], sha512)) {
      throw new Error("The downloaded installer failed verification.");
    }
    packageReady = { path: paths[0], sha512 };
    return set({ status: "ready", version });
  }

  function startCheck(automatic = false) {
    checking ??= (async () => {
      if (packageReady && state) return state;
      if (!await recordUpdateCheck(checkDatePath, automatic)) return null;
      return check();
    })().catch((error: unknown) => set({
      status: "error",
      message: error instanceof Error ? error.message : "Couldn’t check for updates.",
    })).finally(() => { checking = undefined; });
    return checking;
  }

  return {
    canInstall,
    get: () => state,
    checkAutomatically: () => startCheck(true),
    check: async () => {
      const result = await startCheck();
      return result ?? startCheck();
    },
    openInstaller: () => {
      if (canInstall || state?.status !== "available") throw new Error("Check for updates first.");
      return shell.openExternal(installerUrl(state.version));
    },
    restart: async (canRestart: () => boolean) => {
      if (!packageReady || state?.status !== "ready") throw new Error("Wait until an update is ready.");
      const { version } = state;
      set({ status: "restarting", version });
      try {
        if (!canRestart()) throw new Error("Save or close the employee form before restarting.");
        if (!await matchesFile(packageReady.path, packageReady.sha512)) {
          packageReady = undefined;
          throw new Error("The downloaded installer changed. Check for updates again.");
        }
        if (!canRestart()) throw new Error("Save or close the employee form before restarting.");
        autoUpdater.quitAndInstall(false);
      } catch (error) {
        set(packageReady ? { status: "ready", version } : { status: "error", message: "Check for updates again." });
        throw error;
      }
    },
  };
}
