import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

function key(): Buffer {
  const secret =
    process.env.AUTH_SECRET?.trim() || "autocm-dev-secret-change-me-please-123456";
  return createHash("sha256").update(secret).digest();
}

/** Chiffre un jeton OAuth en AES-256-GCM avant stockage dans Turso. */
export function encryptSecret(value: string): string {
  if (!value) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

/** Déchiffre un jeton. Une valeur sans préfixe est renvoyée telle quelle. */
export function decryptSecret(value: string | null | undefined): string {
  if (!value) return "";
  if (!value.startsWith("enc:v1:")) return value;
  const parts = value.split(":");
  if (parts.length !== 5) return "";
  try {
    const [, , ivRaw, tagRaw, dataRaw] = parts;
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(ivRaw, "base64url"));
    decipher.setAuthTag(Buffer.from(tagRaw, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataRaw, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return "";
  }
}
