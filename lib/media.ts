import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

function secret(): string {
  return process.env.AUTH_SECRET?.trim() || "autocm-dev-secret-change-me-please-123456";
}

export function signMedia(userId: string, assetId: string, exp: number): string {
  return createHmac("sha256", secret())
    .update(`${userId}.${assetId}.${exp}`)
    .digest("base64url");
}

/** URL publique temporaire pour qu'Instagram puisse télécharger une image. */
export function signedMediaUrl(userId: string, assetId: string, ttlSeconds = 3600): string {
  const origin = (
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") || "https://autocm-seven.vercel.app"
  );
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = signMedia(userId, assetId, exp);
  return `${origin}/api/media/${encodeURIComponent(assetId)}?u=${encodeURIComponent(userId)}&exp=${exp}&sig=${sig}`;
}

export function verifyMediaSignature(
  userId: string,
  assetId: string,
  exp: string,
  sig: string,
): boolean {
  const expires = Number(exp);
  if (!Number.isFinite(expires) || expires < Math.floor(Date.now() / 1000)) return false;
  const expected = signMedia(userId, assetId, expires);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
