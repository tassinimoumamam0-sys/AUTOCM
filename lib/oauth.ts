import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { connectAccount, log } from "./data";
import { envValue } from "./env";
import type { Platform } from "./types";

export type OAuthProvider = "facebook" | "linkedin" | "youtube";

const AUTH_SECRET_FALLBACK = "autocm-dev-secret-change-me-please-123456";

function env(name: string): string {
  return process.env[name]?.trim() ?? "";
}

export function appOrigin(): string {
  return env("NEXT_PUBLIC_APP_URL").replace(/\/$/, "") || "https://autocm-three.vercel.app";
}

export function graphVersion(): string {
  return env("META_GRAPH_VERSION") || "v27.0";
}

export function linkedinVersion(): string {
  return env("LINKEDIN_API_VERSION") || "202611";
}

export function providerEnv(provider: OAuthProvider): {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  configured: boolean;
  missing: string[];
} {
  const names: Record<OAuthProvider, [string, string]> = {
    facebook: ["FACEBOOK_APP_ID", "FACEBOOK_APP_SECRET"],
    linkedin: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"],
    youtube: ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET"],
  };
  const [idName, secretName] = names[provider];
  // YouTube réutilise le client OAuth Google existant si YOUTUBE_* n'est pas défini.
  const clientId =
    provider === "youtube"
      ? envValue("YOUTUBE_CLIENT_ID") || envValue("GOOGLE_CLIENT_ID")
      : env(idName);
  // Tolère aussi l'ancien nom « Client_secret » présent dans Vercel.
  const clientSecret =
    provider === "youtube"
      ? envValue("YOUTUBE_CLIENT_SECRET") ||
        envValue("GOOGLE_CLIENT_SECRET") ||
        envValue("Client_secret")
      : env(secretName);
  const missing: string[] = [];
  if (!clientId) missing.push(provider === "youtube" ? "GOOGLE_CLIENT_ID ou YOUTUBE_CLIENT_ID" : idName);
  if (!clientSecret)
    missing.push(provider === "youtube" ? "GOOGLE_CLIENT_SECRET ou YOUTUBE_CLIENT_SECRET" : secretName);
  return {
    clientId,
    clientSecret,
    redirectUri: `${appOrigin()}/api/auth/social/${provider}/callback`,
    configured: missing.length === 0,
    missing,
  };
}

/* ---------- Jeton d'état OAuth signé (anti-CSRF) ---------- */

function signState(payload: string): string {
  const secret = env("AUTH_SECRET") || AUTH_SECRET_FALLBACK;
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createOAuthState(provider: OAuthProvider, userId: string): string {
  const exp = Math.floor(Date.now() / 1000) + 600;
  const payload = `${provider}.${userId}.${exp}.${randomBytes(8).toString("hex")}`;
  return `${payload}.${signState(payload)}`;
}

export function verifyOAuthState(
  state: string,
  provider: OAuthProvider,
  userId: string,
): boolean {
  const parts = state.split(".");
  if (parts.length !== 5) return false;
  const [stateProvider, stateUser, expRaw, nonce, sig] = parts;
  if (stateProvider !== provider || stateUser !== userId || !nonce) return false;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const payload = `${stateProvider}.${stateUser}.${expRaw}.${nonce}`;
  const expected = signState(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/* ---------- URL d'autorisation ---------- */

const META_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "pages_read_user_content",
  "pages_manage_engagement",
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_comments",
  "instagram_manage_insights",
  "business_management",
].join(",");

const LINKEDIN_SCOPES = ["openid", "profile", "w_member_social"].join(" ");

const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/youtube.force-ssl",
].join(" ");

export function buildAuthUrl(provider: OAuthProvider, state: string): string | null {
  const cfg = providerEnv(provider);
  if (!cfg.configured) return null;
  if (provider === "facebook") {
    const url = new URL(`https://www.facebook.com/${graphVersion()}/dialog/oauth`);
    url.searchParams.set("client_id", cfg.clientId);
    url.searchParams.set("redirect_uri", cfg.redirectUri);
    url.searchParams.set("state", state);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", META_SCOPES);
    return url.toString();
  }
  if (provider === "linkedin") {
    const url = new URL("https://www.linkedin.com/oauth/v2/authorization");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", cfg.clientId);
    url.searchParams.set("redirect_uri", cfg.redirectUri);
    url.searchParams.set("state", state);
    url.searchParams.set("scope", LINKEDIN_SCOPES);
    return url.toString();
  }
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", cfg.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", YOUTUBE_SCOPES);
  url.searchParams.set("state", state);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  return url.toString();
}

/* ---------- Échange du code et enregistrement des comptes ---------- */

type Json = Record<string, unknown>;

function asRecord(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function apiError(data: unknown, fallback: string): string {
  const rec = asRecord(data);
  const err = asRecord(rec?.error);
  const message =
    (typeof err?.message === "string" && err.message) ||
    (typeof rec?.error_description === "string" && rec.error_description) ||
    (typeof rec?.message === "string" && rec.message) ||
    (typeof rec?.error === "string" && rec.error) ||
    "";
  return message || fallback;
}

export type ConnectOutcome = { ok: boolean; platforms: Platform[]; error?: string };

async function connectMeta(userId: string, code: string): Promise<ConnectOutcome> {
  const cfg = providerEnv("facebook");
  if (!cfg.configured) return { ok: false, platforms: [], error: "missing_config" };
  const base = `https://graph.facebook.com/${graphVersion()}`;
  try {
    const shortUrl = new URL(`${base}/oauth/access_token`);
    shortUrl.searchParams.set("client_id", cfg.clientId);
    shortUrl.searchParams.set("client_secret", cfg.clientSecret);
    shortUrl.searchParams.set("redirect_uri", cfg.redirectUri);
    shortUrl.searchParams.set("code", code);
    const shortRes = await fetch(shortUrl, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
    const shortData = (await shortRes.json().catch(() => ({}))) as Json;
    const shortToken = typeof shortData.access_token === "string" ? shortData.access_token : "";
    if (!shortRes.ok || !shortToken) return { ok: false, platforms: [], error: "token" };

    const longUrl = new URL(`${base}/oauth/access_token`);
    longUrl.searchParams.set("grant_type", "fb_exchange_token");
    longUrl.searchParams.set("client_id", cfg.clientId);
    longUrl.searchParams.set("client_secret", cfg.clientSecret);
    longUrl.searchParams.set("fb_exchange_token", shortToken);
    const longRes = await fetch(longUrl, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
    const longData = (await longRes.json().catch(() => ({}))) as Json;
    const userToken =
      (typeof longData.access_token === "string" && longData.access_token) || shortToken;

    const pagesUrl = new URL(`${base}/me/accounts`);
    pagesUrl.searchParams.set(
      "fields",
      "id,name,access_token,instagram_business_account{id,username}",
    );
    pagesUrl.searchParams.set("limit", "100");
    pagesUrl.searchParams.set("access_token", userToken);
    const pagesRes = await fetch(pagesUrl, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
    const pagesData = (await pagesRes.json().catch(() => ({}))) as Json;
    if (!pagesRes.ok) return { ok: false, platforms: [], error: apiError(pagesData, "pages") };
    const pages = Array.isArray(pagesData.data) ? (pagesData.data as Json[]) : [];
    if (pages.length === 0) return { ok: false, platforms: [], error: "no_pages" };

    const platforms: Platform[] = [];
    for (const page of pages) {
      const pageId = typeof page.id === "string" ? page.id : "";
      const pageName = typeof page.name === "string" ? page.name : "";
      const pageToken = typeof page.access_token === "string" ? page.access_token : "";
      if (!pageId || !pageToken) continue;
      await connectAccount({
        userId,
        platform: "facebook",
        handle: pageName || pageId,
        providerRef: pageId,
        accessToken: pageToken,
        tokenExpiresAt: null,
        metadata: { pageId, pageName },
      });
      if (!platforms.includes("facebook")) platforms.push("facebook");

      const ig = asRecord(page.instagram_business_account);
      const igId = typeof ig?.id === "string" ? ig.id : "";
      if (igId) {
        const username = typeof ig?.username === "string" ? ig.username : "";
        await connectAccount({
          userId,
          platform: "instagram",
          handle: username || igId,
          providerRef: igId,
          accessToken: pageToken,
          tokenExpiresAt: null,
          metadata: { pageId, pageName, igUserId: igId },
        });
        if (!platforms.includes("instagram")) platforms.push("instagram");
      }
    }
    if (platforms.length === 0) return { ok: false, platforms: [], error: "no_pages" };
    return { ok: true, platforms };
  } catch {
    return { ok: false, platforms: [], error: "network" };
  }
}

async function connectLinkedIn(userId: string, code: string): Promise<ConnectOutcome> {
  const cfg = providerEnv("linkedin");
  if (!cfg.configured) return { ok: false, platforms: [], error: "missing_config" };
  try {
    const tokenRes = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: cfg.redirectUri,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
      }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    const tokenData = (await tokenRes.json().catch(() => ({}))) as Json;
    const accessToken = typeof tokenData.access_token === "string" ? tokenData.access_token : "";
    if (!tokenRes.ok || !accessToken) return { ok: false, platforms: [], error: "token" };
    const expiresIn = Number(tokenData.expires_in) || 0;
    const expiresAt = expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;

    const profileRes = await fetch("https://api.linkedin.com/v2/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    const profile = (await profileRes.json().catch(() => ({}))) as Json;
    const sub = typeof profile.sub === "string" ? profile.sub : "";
    if (!profileRes.ok || !sub) return { ok: false, platforms: [], error: "profile" };
    const name =
      (typeof profile.name === "string" && profile.name) ||
      [profile.given_name, profile.family_name].filter((v) => typeof v === "string").join(" ") ||
      "LinkedIn";
    await connectAccount({
      userId,
      platform: "linkedin",
      handle: name,
      providerRef: `urn:li:person:${sub}`,
      accessToken,
      tokenExpiresAt: expiresAt,
      metadata: { name },
    });
    return { ok: true, platforms: ["linkedin"] };
  } catch {
    return { ok: false, platforms: [], error: "network" };
  }
}

async function connectYouTube(userId: string, code: string): Promise<ConnectOutcome> {
  const cfg = providerEnv("youtube");
  if (!cfg.configured) return { ok: false, platforms: [], error: "missing_config" };
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: cfg.redirectUri,
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    const tokenData = (await tokenRes.json().catch(() => ({}))) as Json;
    const accessToken = typeof tokenData.access_token === "string" ? tokenData.access_token : "";
    if (!tokenRes.ok || !accessToken) return { ok: false, platforms: [], error: "token" };
    const refreshToken = typeof tokenData.refresh_token === "string" ? tokenData.refresh_token : null;
    const expiresIn = Number(tokenData.expires_in) || 3600;
    const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();

    const channelRes = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      },
    );
    const channelData = (await channelRes.json().catch(() => ({}))) as Json;
    if (!channelRes.ok) return { ok: false, platforms: [], error: apiError(channelData, "channel") };
    const items = Array.isArray(channelData.items) ? (channelData.items as Json[]) : [];
    const first = items[0];
    const channelId = typeof first?.id === "string" ? first.id : "";
    if (!channelId) return { ok: false, platforms: [], error: "no_channel" };
    const snippet = asRecord(first?.snippet);
    const title = typeof snippet?.title === "string" ? snippet.title : "YouTube";
    await connectAccount({
      userId,
      platform: "youtube",
      handle: title,
      providerRef: channelId,
      accessToken,
      refreshToken,
      tokenExpiresAt: expiresAt,
      metadata: { channelId, title },
    });
    return { ok: true, platforms: ["youtube"] };
  } catch {
    return { ok: false, platforms: [], error: "network" };
  }
}

export async function completeOAuth(
  userId: string,
  provider: OAuthProvider,
  code: string,
): Promise<ConnectOutcome> {
  let outcome: ConnectOutcome;
  if (provider === "facebook") outcome = await connectMeta(userId, code);
  else if (provider === "linkedin") outcome = await connectLinkedIn(userId, code);
  else outcome = await connectYouTube(userId, code);

  if (outcome.ok) {
    const labels: Record<Platform, string> = {
      facebook: "Facebook",
      instagram: "Instagram",
      linkedin: "LinkedIn",
      youtube: "YouTube",
    };
    await log(
      userId,
      "account",
      `Compte(s) connecté(s) via OAuth officiel : ${outcome.platforms.map((p) => labels[p]).join(", ")}.`,
    );
  } else {
    await log(
      userId,
      "account",
      `Connexion OAuth ${provider} échouée (${outcome.error ?? "erreur"}).`,
      "warn",
    );
  }
  return outcome;
}
