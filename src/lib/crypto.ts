// 機微情報(給与・生年月日など)の列単位暗号化。AES-256-GCM。
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function key(): Buffer {
  const b64 = process.env.DATA_ENCRYPTION_KEY;
  if (!b64) throw new Error("DATA_ENCRYPTION_KEY が設定されていません");
  const k = Buffer.from(b64, "base64");
  if (k.length !== 32) throw new Error("DATA_ENCRYPTION_KEY は32バイトをbase64にしたものを設定してください");
  return k;
}

const PREFIX = "enc:v1:";

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return PREFIX + Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}

export function decrypt(token: string): string {
  if (!token.startsWith(PREFIX)) throw new Error("暗号化されていない値です");
  const raw = Buffer.from(token.slice(PREFIX.length), "base64");
  const d = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
}

export const encNum = (n: number) => encrypt(String(n));
export const decNum = (t: string | null | undefined) => (t ? Number(decrypt(t)) : null);
