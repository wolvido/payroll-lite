import { Arch, build, Platform } from "electron-builder";
import electronPath from "electron";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { signUpdate } from "./sign-update.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));
const metadata = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const release = join(root, "release", metadata.version);
const output = join(release, "installer");
await mkdir(release, { recursive: true });
const staging = await mkdtemp(join(release, ".installer-stage-"));
try {
  await mkdir(join(staging, "dist"));
  const assets = ["index.html", "main.cjs", "preload.cjs", "renderer.js",
    "renderer.css", "logo.svg", "payroll-lite.ico", "update-public.pem"];
  await Promise.all(assets.map((name) => copyFile(join(root, "dist", name), join(staging, "dist", name))));
  await writeFile(join(staging, "package.json"), JSON.stringify({
    name: metadata.name,
    version: metadata.version,
    description: "Payroll Lite desktop payroll",
    author: "Payroll Lite",
    main: metadata.main,
  }));

  await build({
    projectDir: root,
    publish: "never",
    targets: Platform.WINDOWS.createTarget(["nsis"], Arch.x64),
    config: {
      appId: "com.wolvido.payroll-lite",
      productName: "Payroll Lite",
      directories: { app: staging, output },
      electronVersion: metadata.devDependencies.electron,
      electronDist: dirname(electronPath),
      files: ["dist/**/*", "!node_modules/**/*"],
      npmRebuild: false,
      asar: true,
      publish: { provider: "github", owner: "wolvido", repo: "payroll-lite" },
      win: { icon: join(root, "assets", "payroll-lite.ico"), executableName: "Payroll Lite" },
      nsis: {
        artifactName: "Payroll-Lite-Setup-${version}-${arch}.${ext}",
        include: join(root, "installer", "updates.nsh"),
        oneClick: false,
        perMachine: false,
        runAfterFinish: false,
        deleteAppDataOnUninstall: false,
      },
    },
  });
  await signUpdate(output, metadata.version, join(root, "assets", "update-public.pem"));
} finally {
  const target = resolve(staging);
  if (!target.startsWith(resolve(release) + sep)) throw new Error("Unexpected installer staging directory.");
  await rm(target, { recursive: true, force: true });
}
