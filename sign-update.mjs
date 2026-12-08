import { createHash, createPrivateKey, createPublicKey, sign } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function signUpdate(output, version, publicKeyPath) {
  const encodedKey = process.env.PAYROLL_LITE_UPDATE_SIGN_KEY;
  const keyPath = process.env.PAYROLL_LITE_UPDATE_SIGN_KEY_FILE ||
    (process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "PayrollLiteReleaseSigning", "update-private.pem"));
  let keyBytes;
  try {
    keyBytes = encodedKey ? Buffer.from(encodedKey, "base64") : keyPath && await readFile(keyPath);
  } catch (error) {
    if (error.code !== "ENOENT" || process.env.PAYROLL_LITE_UPDATE_SIGN_KEY_FILE) throw error;
  }
  if (!keyBytes) {
    await rm(join(output, "payroll-lite-update.json"), { force: true });
    console.log("Update signature skipped because no Payroll Lite release signing key is configured.");
    return;
  }

  const key = createPrivateKey(keyBytes);
  const publicKey = createPublicKey(key).export({ format: "der", type: "spki" });
  const expected = createPublicKey(await readFile(publicKeyPath)).export({ format: "der", type: "spki" });
  if (!publicKey.equals(expected)) throw new Error("The update signer does not match Payroll Lite’s public key.");

  const file = `Payroll-Lite-Setup-${version}-x64.exe`;
  const hash = createHash("sha512");
  for await (const data of createReadStream(join(output, file))) hash.update(data);
  const sha512 = hash.digest("base64");
  const signature = sign(null, Buffer.from(JSON.stringify({ version, file, sha512 })), key).toString("base64");
  await writeFile(join(output, "payroll-lite-update.json"), JSON.stringify({ version, file, sha512, signature }) + "\n");
}
