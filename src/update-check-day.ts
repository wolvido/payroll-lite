import { readFile, writeFile } from "node:fs/promises";

export async function recordUpdateCheck(path: string, automatic: boolean, now = new Date()) {
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].join("-");
  if (automatic && await readFile(path, "utf8").catch(() => "") === today) return false;

  try {
    await writeFile(path, today);
  } catch {
    // Manual checks still work if the profile cannot save the automatic check date.
    return !automatic;
  }
  return true;
}
