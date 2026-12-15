import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { nowIso, q, run, uid } from "./db";
import type { Locale, User } from "./types";
import { getSettings } from "./data";

const COOKIE = "autocm_session";
const MAX_AGE = 60 * 60 * 24 * 30;

function secret(): Uint8Array {
  const value = process.env.AUTH_SECRET?.trim() || "autocm-dev-secret-change-me-please-123456";
  return new TextEncoder().encode(value);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored || !stored.includes(":")) return false;
  const [salt, hash] = stored.split(":");
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

export async function createSession(userId: string): Promise<void> {
  const token = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export async function getSessionUser(): Promise<User | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const id = payload.sub;
    if (!id) return null;
    const rows = await q<User>("SELECT * FROM users WHERE id = ? LIMIT 1", [id]);
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<User> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireOnboarded(): Promise<User> {
  const user = await requireUser();
  const settings = await getSettings(user.id);
  if (!settings) redirect("/onboarding");
  return user;
}

export async function registerUser(
  email: string,
  password: string,
  name: string,
  locale: Locale = "fr",
): Promise<{ user?: User; error?: "exists" | "invalid" | "weak" }> {
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)) return { error: "invalid" };
  if (password.length < 8) return { error: "weak" };
  const existing = await q<User>("SELECT id FROM users WHERE email = ? LIMIT 1", [normalized]);
  if (existing.length > 0) return { error: "exists" };
  const id = uid();
  await run(
    "INSERT INTO users (id, email, password_hash, name, google_id, locale, timezone, created_at) VALUES (?, ?, ?, ?, NULL, ?, ?, ?)",
    [id, normalized, hashPassword(password), name.trim() || null, locale, "Europe/Paris", nowIso()],
  );
  const created = await q<User>("SELECT * FROM users WHERE id = ?", [id]);
  return { user: created[0] };
}

export async function authenticate(email: string, password: string): Promise<User | null> {
  const normalized = email.trim().toLowerCase();
  const rows = await q<User>("SELECT * FROM users WHERE email = ? LIMIT 1", [normalized]);
  const user = rows[0];
  if (!user) return null;
  if (!verifyPassword(password, user.password_hash)) return null;
  return user;
}

export async function findOrCreateGoogleUser(
  googleId: string,
  email: string,
  name: string | null,
): Promise<User> {
  const normalized = email.trim().toLowerCase();
  const byGoogle = await q<User>("SELECT * FROM users WHERE google_id = ? LIMIT 1", [googleId]);
  if (byGoogle[0]) return byGoogle[0];
  const byEmail = await q<User>("SELECT * FROM users WHERE email = ? LIMIT 1", [normalized]);
  if (byEmail[0]) {
    await run("UPDATE users SET google_id = ? WHERE id = ?", [googleId, byEmail[0].id]);
    return { ...byEmail[0], google_id: googleId };
  }
  const id = uid();
  await run(
    "INSERT INTO users (id, email, password_hash, name, google_id, locale, timezone, created_at) VALUES (?, ?, NULL, ?, ?, 'fr', 'Europe/Paris', ?)",
    [id, normalized, name, googleId, nowIso()],
  );
  const rows = await q<User>("SELECT * FROM users WHERE id = ?", [id]);
  return rows[0];
}
