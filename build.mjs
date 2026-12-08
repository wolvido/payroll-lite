import { build } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";

await mkdir("dist", { recursive: true });
await Promise.all([
  build({ entryPoints: ["src/main.ts", "src/preload.ts"], outdir: "dist",
    bundle: true, platform: "node", format: "cjs", external: ["electron"], outExtension: { ".js": ".cjs" } }),
  build({ entryPoints: ["src/renderer.tsx"], outdir: "dist", bundle: true, format: "esm" }),
  copyFile("src/index.html", "dist/index.html"),
  ...["logo.svg", "payroll-lite.ico", "update-public.pem"].map((file) => copyFile("assets/" + file, "dist/" + file)),
]);
