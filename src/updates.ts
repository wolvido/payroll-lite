import type { UpdateStatus } from "./schema";
import { z } from "zod";

const ownerAndRepo = "wolvido/payroll-lite";
const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export async function checkForUpdates(current: string): Promise<UpdateStatus> {
  const response = await fetch(`https://api.github.com/repos/${ownerAndRepo}/releases/latest`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "Payroll Lite" },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  }).catch(() => { throw new Error("Couldn’t reach GitHub. Check your internet connection and try again."); });

  if (response.status === 404) return { status: "unpublished" };
  if (response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) {
    throw new Error("Too many update checks. Try again in an hour.");
  }
  if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}. Try again later.`);

  const release: { tag_name?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown } | null =
    await response.json().catch(() => null);
  const latest = typeof release?.tag_name === "string" && release.tag_name.startsWith("v")
    ? release.tag_name.slice(1) : "";
  if (!stableVersion.test(latest) || !stableVersion.test(current) ||
      release?.draft !== false || release?.prerelease !== false) {
    throw new Error("GitHub didn’t return a stable Payroll Lite release.");
  }

  const currentParts = current.split(".").map(BigInt);
  const newer = latest.split(".").map(BigInt)
    .map((part, index) => part - currentParts[index])
    .find((part) => part !== 0n);
  if (newer === undefined || newer < 0n) return { status: "current" };

  const installer = `Payroll-Lite-Setup-${latest}-x64.exe`;
  const hasInstaller = Array.isArray(release.assets) &&
    release.assets.some((asset: { name?: string; state?: string } | null) =>
      asset?.name === installer && asset?.state === "uploaded");
  if (!hasInstaller) throw new Error(`Payroll Lite ${latest} is listed on GitHub, but its Windows installer is unavailable.`);
  return { status: "available", version: latest };
}

export function installerUrl(version: string) {
  return `https://github.com/${ownerAndRepo}/releases/download/v${version}/Payroll-Lite-Setup-${version}-x64.exe`;
}

const encoded64 = z.string().regex(/^[A-Za-z0-9+/]{86}==$/);
const signatureSchema = z.object({
  version: z.string().regex(stableVersion), file: z.string(), sha512: encoded64, signature: encoded64,
}).strict();

export async function loadSignedUpdate(version: string) {
  const url = `https://github.com/${ownerAndRepo}/releases/download/v${version}/payroll-lite-update.json`;
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
    .catch(() => { throw new Error("Couldn’t download the signed update information from GitHub."); });
  if (!response.ok) throw new Error("This release doesn’t have a signed in-app update available.");
  const result = signatureSchema.safeParse(await response.json().catch(() => null));
  if (!result.success || result.data.version !== version ||
      result.data.file !== `Payroll-Lite-Setup-${version}-x64.exe`) {
    throw new Error("GitHub returned invalid signed update information.");
  }
  return result.data;
}
