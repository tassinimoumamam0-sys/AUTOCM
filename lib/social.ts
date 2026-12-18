import "server-only";
import {
  getAccount,
  updateAccountTokens,
} from "./data";
import { signedMediaUrl } from "./media";
import {
  appOrigin,
  graphVersion,
  linkedinVersion,
  providerEnv,
  type OAuthProvider,
} from "./oauth";
import {
  isPlatformAvailable,
  PLATFORMS,
  PLATFORM_LABELS,
  type Platform,
  type SocialAccount,
} from "./types";

type Json = Record<string, unknown>;

export function appUrl(): string {
  return appOrigin();
}

function asRecord(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ---------- Configuration ---------- */

export function providerForPlatform(platform: Platform): OAuthProvider {
  if (platform === "facebook" || platform === "instagram") return "facebook";
  return platform;
}

export function missingEnvForPlatform(platform: Platform): string[] {
  if (!isPlatformAvailable(platform)) return [];
  return providerEnv(providerForPlatform(platform)).missing;
}

export function platformConfigured(platform: Platform): boolean {
  return isPlatformAvailable(platform) && missingEnvForPlatform(platform).length === 0;
}

/** Vrai si au moins une API sociale officielle active est configurée. */
export function socialConfigured(): boolean {
  return PLATFORMS.some((platform) => isPlatformAvailable(platform) && platformConfigured(platform));
}

/* ---------- Outils média et requêtes ---------- */

function parseDataUrl(dataUrl: string): { buffer: Buffer; mime: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl);
  if (!match) return null;
  try {
    return { mime: match[1], buffer: Buffer.from(match[2], "base64") };
  } catch {
    return null;
  }
}

function fileExtension(mime: string, fallbackName: string): string {
  const fromName = /\.([a-z0-9]{2,5})$/i.exec(fallbackName)?.[1];
  if (fromName) return fromName.toLowerCase();
  if (mime.includes("jpeg")) return "jpg";
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("mp4")) return "mp4";
  if (mime.includes("quicktime")) return "mov";
  if (mime.includes("webm")) return "webm";
  return "bin";
}

function graphBase(): string {
  return `https://graph.facebook.com/${graphVersion()}`;
}

function graphError(data: unknown, fallback: string): string {
  const rec = asRecord(data);
  const err = asRecord(rec?.error);
  if (typeof err?.message === "string" && err.message) return err.message;
  if (typeof rec?.message === "string" && rec.message) return rec.message;
  return fallback;
}

function googleError(data: unknown, fallback: string): string {
  const rec = asRecord(data);
  const err = asRecord(rec?.error);
  if (typeof err?.message === "string" && err.message) return err.message;
  if (typeof rec?.error_description === "string" && rec.error_description) return rec.error_description;
  if (typeof rec?.error === "string" && rec.error) return rec.error;
  return fallback;
}

/* ---------- Publication ---------- */

export type PublishMedia = {
  assetId: string;
  dataUrl: string;
  mime: string;
  name: string;
};

type PlatformOutcome = {
  ok: boolean;
  id?: string;
  error?: string;
  retryable?: boolean;
  /** Vrai si le réseau refuse l'envoi automatique mais le post est prêt pour une publication manuelle. */
  manual?: boolean;
};

function fail(error: string, retryable = true): PlatformOutcome {
  return { ok: false, error, retryable };
}

async function publishFacebook(
  account: SocialAccount,
  content: string,
  media: PublishMedia | null,
): Promise<PlatformOutcome> {
  const token = account.access_token;
  const pageId = account.provider_ref;
  if (!token || !pageId) return fail("Compte Facebook non connecté.", false);

  if (media && media.mime.startsWith("image/")) {
    const parsed = parseDataUrl(media.dataUrl);
    if (!parsed) return fail("Image invalide.", false);
    const form = new FormData();
    form.set("message", content);
    form.set("access_token", token);
    form.set(
      "source",
      new Blob([new Uint8Array(parsed.buffer)], { type: parsed.mime || media.mime }),
      `${media.assetId}.${fileExtension(parsed.mime || media.mime, media.name)}`,
    );
    try {
      const res = await fetch(`${graphBase()}/${encodeURIComponent(pageId)}/photos`, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(60_000),
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as Json;
      const id =
        (typeof data.post_id === "string" && data.post_id) ||
        (typeof data.id === "string" && data.id) ||
        "";
      if (!res.ok || !id) return fail(graphError(data, `Facebook a refusé la publication (${res.status}).`));
      return { ok: true, id };
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Erreur réseau Facebook.");
    }
  }

  try {
    const res = await fetch(`${graphBase()}/${encodeURIComponent(pageId)}/feed`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ message: content, access_token: token }),
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as Json;
    const id = typeof data.id === "string" ? data.id : "";
    if (!res.ok || !id) return fail(graphError(data, `Facebook a refusé la publication (${res.status}).`));
    return { ok: true, id };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Erreur réseau Facebook.");
  }
}

async function publishInstagram(
  account: SocialAccount,
  content: string,
  media: PublishMedia | null,
): Promise<PlatformOutcome> {
  const token = account.access_token;
  const igId = account.provider_ref;
  if (!token || !igId) return fail("Compte Instagram non connecté.", false);
  if (!media || !media.mime.startsWith("image/")) {
    return fail(
      "Instagram exige une image dans la publication (les posts texte seul ne sont pas acceptés par l'API).",
      false,
    );
  }
  const imageUrl = signedMediaUrl(account.user_id, media.assetId, 3600);
  if (!imageUrl.startsWith("https://")) {
    return fail(
      "Instagram exige une URL publique HTTPS. Définissez NEXT_PUBLIC_APP_URL avec votre domaine public.",
      false,
    );
  }
  try {
    const createRes = await fetch(`${graphBase()}/${encodeURIComponent(igId)}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ image_url: imageUrl, caption: content, access_token: token }),
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    });
    const createData = (await createRes.json().catch(() => ({}))) as Json;
    const containerId = typeof createData.id === "string" ? createData.id : "";
    if (!createRes.ok || !containerId) {
      return fail(graphError(createData, `Instagram a refusé l'image (${createRes.status}).`));
    }

    let ready = false;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await delay(attempt === 0 ? 1500 : 2000);
      const statusRes = await fetch(
        `${graphBase()}/${encodeURIComponent(containerId)}?fields=status_code&access_token=${encodeURIComponent(token)}`,
        { signal: AbortSignal.timeout(20_000), cache: "no-store" },
      );
      const statusData = (await statusRes.json().catch(() => ({}))) as Json;
      const status = typeof statusData.status_code === "string" ? statusData.status_code : "";
      if (status === "FINISHED") {
        ready = true;
        break;
      }
      if (status === "ERROR" || status === "EXPIRED") {
        return fail(
          "Instagram n'a pas pu traiter l'image. Utilisez une image JPG ou PNG accessible publiquement.",
        );
      }
    }
    if (!ready) return fail("Instagram met trop de temps à préparer l'image. Réessayez.");

    const publishRes = await fetch(`${graphBase()}/${encodeURIComponent(igId)}/media_publish`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ creation_id: containerId, access_token: token }),
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    });
    const publishData = (await publishRes.json().catch(() => ({}))) as Json;
    const id = typeof publishData.id === "string" ? publishData.id : "";
    if (!publishRes.ok || !id) {
      return fail(graphError(publishData, `Instagram a refusé la publication (${publishRes.status}).`));
    }
    return { ok: true, id };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Erreur réseau Instagram.");
  }
}

async function publishLinkedIn(
  account: SocialAccount,
  content: string,
  media: PublishMedia | null,
): Promise<PlatformOutcome> {
  const token = account.access_token;
  const author = account.provider_ref;
  if (!token || !author) return fail("Compte LinkedIn non connecté.", false);
  if (content.length > 3000) {
    return fail("LinkedIn limite le texte d'une publication à 3000 caractères.", false);
  }
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    "LinkedIn-Version": linkedinVersion(),
    "X-Restli-Protocol-Version": "2.0.0",
  };
  try {
    let imageUrn: string | null = null;
    if (media && media.mime.startsWith("image/")) {
      const parsed = parseDataUrl(media.dataUrl);
      if (!parsed) return fail("Image invalide.", false);
      const initRes = await fetch("https://api.linkedin.com/rest/images?action=initializeUpload", {
        method: "POST",
        headers,
        body: JSON.stringify({ initializeUploadRequest: { owner: author } }),
        signal: AbortSignal.timeout(30_000),
        cache: "no-store",
      });
      const initData = (await initRes.json().catch(() => ({}))) as Json;
      const value = asRecord(initData.value);
      const uploadUrl = typeof value?.uploadUrl === "string" ? value.uploadUrl : "";
      const image = typeof value?.image === "string" ? value.image : "";
      if (!initRes.ok || !uploadUrl || !image) {
        return fail(googleError(initData, `LinkedIn a refusé l'image (${initRes.status}).`));
      }
      const uploadRes = await fetch(uploadUrl, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": parsed.mime || media.mime },
        body: new Uint8Array(parsed.buffer),
        signal: AbortSignal.timeout(60_000),
        cache: "no-store",
      });
      if (!uploadRes.ok) {
        const uploadData = (await uploadRes.json().catch(() => ({}))) as Json;
        return fail(googleError(uploadData, `Envoi de l'image LinkedIn impossible (${uploadRes.status}).`));
      }
      imageUrn = image;
    }

    const body: Json = {
      author,
      commentary: content,
      visibility: "PUBLIC",
      distribution: {
        feedDistribution: "MAIN_FEED",
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    };
    if (imageUrn) body.content = { media: { id: imageUrn } };

    const res = await fetch("https://api.linkedin.com/rest/posts", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as Json;
    if (!res.ok) return fail(googleError(data, `LinkedIn a refusé la publication (${res.status}).`));
    const id = res.headers.get("x-restli-id") || (typeof data.id === "string" ? data.id : "");
    return { ok: true, id: id || undefined };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Erreur réseau LinkedIn.");
  }
}

export async function freshYouTubeToken(account: SocialAccount): Promise<string> {
  const token = account.access_token || "";
  const expiresAt = account.token_expires_at ? new Date(account.token_expires_at).getTime() : 0;
  if (!account.refresh_token || !expiresAt || expiresAt - Date.now() > 60_000) return token;
  const cfg = providerEnv("youtube");
  if (!cfg.configured) return token;
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: account.refresh_token,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
      }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as Json;
    if (!res.ok || typeof data.access_token !== "string") return token;
    const expiresIn = Number(data.expires_in) || 3600;
    const nextExpiry = new Date(Date.now() + expiresIn * 1000).toISOString();
    const nextRefresh = typeof data.refresh_token === "string" ? data.refresh_token : null;
    account.access_token = data.access_token;
    account.token_expires_at = nextExpiry;
    await updateAccountTokens(account.user_id, "youtube", {
      accessToken: data.access_token,
      refreshToken: nextRefresh,
      tokenExpiresAt: nextExpiry,
    });
    return data.access_token;
  } catch {
    return token;
  }
}

/**
 * Posts texte ou photo sur la chaîne (YouTube Data API `posts.insert` + `posts.imageUpload`).
 * L'API est en phase pilote sur projets approuvés : en cas de refus 403, le post reste prêt
 * à publier manuellement (statut « ready ») au lieu d'échouer.
 */
async function publishYouTubePost(
  account: SocialAccount,
  content: string,
  media: PublishMedia | null,
): Promise<PlatformOutcome> {
  const channelId = account.provider_ref;
  const token = await freshYouTubeToken(account);
  if (!token) return fail("Jeton YouTube expiré ou illisible. Reconnectez YouTube dans Mes comptes.", false);
  if (!channelId) return fail("Chaîne YouTube non connectée.", false);
  const text = content.slice(0, 10_000);
  const isImage = Boolean(media && media.mime.startsWith("image/"));
  if (!isImage && !text.trim()) return fail("Texte de publication vide.", false);
  const pilotMessage =
    "YouTube n'ouvre les posts texte/photo par API qu'à des projets pilotes approuvés (accès public prévu en 2027). Ce post est prêt : publiez-le à la main dans YouTube Studio (texte et image ci-joints).";
  try {
    let uploadToken: string | null = null;
    if (isImage && media) {
      const parsed = parseDataUrl(media.dataUrl);
      if (!parsed) return fail("Image invalide.", false);
      const mime = parsed.mime || media.mime;
      if (!/^image\/(jpeg|png|gif|webp)$/i.test(mime)) {
        return fail("YouTube accepte les images JPEG, PNG, GIF ou WebP.", false);
      }
      const uploadRes = await fetch(
        `https://youtube.googleapis.com/upload/youtube/v3/posts/image?channelId=${encodeURIComponent(channelId)}`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": mime },
          body: new Uint8Array(parsed.buffer),
          signal: AbortSignal.timeout(60_000),
          cache: "no-store",
        },
      );
      const uploadData = (await uploadRes.json().catch(() => ({}))) as Json;
      if (uploadRes.status === 403) return { ok: false, manual: true, error: pilotMessage };
      if (!uploadRes.ok) {
        return fail(googleError(uploadData, `YouTube a refusé l'image (${uploadRes.status}).`));
      }
      uploadToken =
        typeof uploadData.imageUploadToken === "string" ? uploadData.imageUploadToken : null;
      if (!uploadToken) return fail("YouTube n'a pas renvoyé de jeton d'image.", false);
    }

    const body: Json = { snippet: { channelId, textDisplay: text } };
    let part = "snippet";
    if (uploadToken) {
      body.attachments = { imageAttachments: [{ uploadToken }] };
      part = "snippet,attachments";
    }
    const res = await fetch(
      `https://youtube.googleapis.com/youtube/v3/posts?part=${encodeURIComponent(part)}`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
        cache: "no-store",
      },
    );
    const data = (await res.json().catch(() => ({}))) as Json;
    if (res.status === 403) return { ok: false, manual: true, error: pilotMessage };
    if (!res.ok) {
      return fail(googleError(data, `YouTube a refusé la publication (${res.status}).`));
    }
    const id = typeof data.id === "string" ? data.id : "";
    return { ok: true, id: id || undefined };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Erreur réseau YouTube.");
  }
}

async function publishYouTube(
  account: SocialAccount,
  content: string,
  media: PublishMedia | null,
): Promise<PlatformOutcome> {
  if (!account.access_token && !account.refresh_token) {
    return fail("Compte YouTube non connecté.", false);
  }
  // Texte ou photo : post sur la chaîne (API posts, accès pilote) ; vidéo : envoi classique.
  if (!media || !media.mime.startsWith("video/")) {
    return publishYouTubePost(account, content, media);
  }
  const parsed = parseDataUrl(media.dataUrl);
  if (!parsed) return fail("Vidéo invalide.", false);
  const token = await freshYouTubeToken(account);
  if (!token) return fail("Jeton YouTube expiré. Reconnectez YouTube.", false);

  const title =
    content
      .split(/\r?\n/)[0]
      .replace(/[<>]/g, "")
      .trim()
      .slice(0, 100) || "Publication AutoCM";
  const description = content.slice(0, 4900);
  const boundary = `autocm${Date.now().toString(36)}`;
  const metadata = JSON.stringify({
    snippet: { title, description, categoryId: "22" },
    status: { privacyStatus: "public", selfDeclaredMadeForKids: false },
  });
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${parsed.mime || media.mime}\r\n\r\n`,
      "utf8",
    ),
    parsed.buffer,
    Buffer.from(`\r\n--${boundary}--`, "utf8"),
  ]);
  try {
    const res = await fetch(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body: new Uint8Array(body),
        signal: AbortSignal.timeout(120_000),
        cache: "no-store",
      },
    );
    const data = (await res.json().catch(() => ({}))) as Json;
    const id = typeof data.id === "string" ? data.id : "";
    if (!res.ok || !id) {
      return fail(googleError(data, `YouTube a refusé la publication (${res.status}).`));
    }
    return { ok: true, id };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Erreur réseau YouTube.");
  }
}

async function publishOnAccount(
  account: SocialAccount,
  content: string,
  media: PublishMedia | null,
): Promise<PlatformOutcome> {
  if (!isPlatformAvailable(account.platform)) {
    return fail(`${PLATFORM_LABELS[account.platform]} : bientôt disponible.`, false);
  }
  if (!platformConfigured(account.platform)) {
    return fail(
      `Configuration ${PLATFORM_LABELS[account.platform]} manquante sur le serveur (${missingEnvForPlatform(account.platform).join(", ")}).`,
      false,
    );
  }
  if (!account.access_token) {
    return fail(`Compte ${PLATFORM_LABELS[account.platform]} sans jeton valide. Reconnectez-le.`, false);
  }
  switch (account.platform) {
    case "facebook":
      return publishFacebook(account, content, media);
    case "instagram":
      return publishInstagram(account, content, media);
    case "linkedin":
      return publishLinkedIn(account, content, media);
    case "youtube":
      return publishYouTube(account, content, media);
    default:
      return fail("Réseau non pris en charge.", false);
  }
}

export type PublishOutcome = {
  ok: boolean;
  results: Partial<Record<Platform, { ok: boolean; id?: string; error?: string; manual?: boolean }>>;
  error: string | null;
  published: number;
  failed: number;
  manualOnly: boolean;
};

/**
 * Publie sur chaque compte actif, via l'API officielle du réseau.
 * Un nouvel essai est tenté une seule fois par réseau en cas d'échec.
 */
export async function publishPost(
  params: { content: string; accounts: SocialAccount[]; media?: PublishMedia | null },
): Promise<PublishOutcome> {
  const results: PublishOutcome["results"] = {};
  const errors: string[] = [];
  let published = 0;
  let failed = 0;
  const seen = new Set<Platform>();

  for (const account of params.accounts) {
    if (!isPlatformAvailable(account.platform)) continue;
    if (seen.has(account.platform)) continue;
    seen.add(account.platform);
    let outcome = await publishOnAccount(account, params.content, params.media ?? null);
    if (!outcome.ok && outcome.retryable !== false) {
      await delay(1200);
      outcome = await publishOnAccount(account, params.content, params.media ?? null);
    }
    results[account.platform] = {
      ok: outcome.ok,
      id: outcome.id,
      error: outcome.error,
      manual: outcome.manual,
    };
    if (outcome.ok) {
      published += 1;
    } else if (!outcome.manual) {
      failed += 1;
      errors.push(`${PLATFORM_LABELS[account.platform]} : ${outcome.error ?? "erreur inconnue"}`);
    } else {
      errors.push(`${PLATFORM_LABELS[account.platform]} : ${outcome.error ?? "publication manuelle nécessaire"}`);
    }
  }

  if (seen.size === 0) {
    return { ok: false, results, error: "Aucun réseau actif sélectionné.", published: 0, failed: 0, manualOnly: false };
  }
  const manualOnly = published === 0 && Object.values(results).some((r) => r?.manual);
  return {
    ok: published > 0,
    results,
    error: errors.length > 0 ? errors.join(" ; ") : null,
    published,
    failed,
    manualOnly,
  };
}

/* ---------- Commentaires : lecture et réponse ---------- */

export type RemoteComment = {
  commentId: string;
  author: string;
  body: string;
};

export async function fetchComments(
  account: SocialAccount,
  remotePostId: string,
): Promise<{ ok: boolean; comments: RemoteComment[]; error?: string }> {
  const token = account.access_token;
  if (!token) return { ok: false, comments: [], error: "Jeton manquant." };
  try {
    if (account.platform === "facebook") {
      const url = `${graphBase()}/${encodeURIComponent(remotePostId)}/comments?fields=id,message,from,created_time&limit=25&access_token=${encodeURIComponent(token)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as Json;
      if (!res.ok) return { ok: false, comments: [], error: graphError(data, "Lecture des commentaires Facebook impossible.") };
      const rows = Array.isArray(data.data) ? (data.data as Json[]) : [];
      const ownId = account.provider_ref;
      const comments: RemoteComment[] = [];
      for (const row of rows) {
        const id = typeof row.id === "string" ? row.id : "";
        const message = typeof row.message === "string" ? row.message : "";
        const from = asRecord(row.from);
        if (!id || !message) continue;
        if (ownId && typeof from?.id === "string" && from.id === ownId) continue;
        comments.push({
          commentId: id,
          author: (typeof from?.name === "string" && from.name) || "Visiteur",
          body: message,
        });
      }
      return { ok: true, comments };
    }
    if (account.platform === "instagram") {
      const url = `${graphBase()}/${encodeURIComponent(remotePostId)}/comments?fields=id,text,username,timestamp&limit=25&access_token=${encodeURIComponent(token)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as Json;
      if (!res.ok) return { ok: false, comments: [], error: graphError(data, "Lecture des commentaires Instagram impossible.") };
      const rows = Array.isArray(data.data) ? (data.data as Json[]) : [];
      const comments: RemoteComment[] = [];
      for (const row of rows) {
        const id = typeof row.id === "string" ? row.id : "";
        const text = typeof row.text === "string" ? row.text : "";
        if (!id || !text) continue;
        comments.push({
          commentId: id,
          author: (typeof row.username === "string" && row.username) || "Visiteur",
          body: text,
        });
      }
      return { ok: true, comments };
    }
    if (account.platform === "youtube") {
      const ytToken = await freshYouTubeToken(account);
      const url = `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId=${encodeURIComponent(remotePostId)}&maxResults=25`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${ytToken}` },
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as Json;
      if (!res.ok) return { ok: false, comments: [], error: googleError(data, "Lecture des commentaires YouTube impossible.") };
      const items = Array.isArray(data.items) ? (data.items as Json[]) : [];
      const comments: RemoteComment[] = [];
      for (const item of items) {
        const top = asRecord(asRecord(item.snippet)?.topLevelComment);
        const snip = asRecord(top?.snippet);
        const id = typeof top?.id === "string" ? top.id : "";
        const text =
          (typeof snip?.textOriginal === "string" && snip.textOriginal) ||
          (typeof snip?.textDisplay === "string" && snip.textDisplay) ||
          "";
        if (!id || !text) continue;
        comments.push({
          commentId: id,
          author: (typeof snip?.authorDisplayName === "string" && snip.authorDisplayName) || "Visiteur",
          body: text,
        });
      }
      return { ok: true, comments };
    }
    return { ok: true, comments: [] };
  } catch (error) {
    return {
      ok: false,
      comments: [],
      error: error instanceof Error ? error.message : "Erreur réseau.",
    };
  }
}

export async function replyToComment(
  userId: string,
  platform: Platform,
  commentId: string,
  message: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!isPlatformAvailable(platform)) {
    return { ok: false, error: `${PLATFORM_LABELS[platform]} : bientôt disponible.` };
  }
  const account = await getAccount(userId, platform);
  if (!account?.access_token) {
    return { ok: false, error: `Compte ${PLATFORM_LABELS[platform]} non connecté.` };
  }
  if (!platformConfigured(platform)) {
    return {
      ok: false,
      error: `Configuration ${PLATFORM_LABELS[platform]} manquante (${missingEnvForPlatform(platform).join(", ")}).`,
    };
  }
  try {
    if (platform === "facebook") {
      const res = await fetch(`${graphBase()}/${encodeURIComponent(commentId)}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ message, access_token: account.access_token }),
        signal: AbortSignal.timeout(30_000),
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as Json;
      if (!res.ok) return { ok: false, error: graphError(data, "Réponse Facebook refusée.") };
      return { ok: true };
    }
    if (platform === "instagram") {
      const res = await fetch(`${graphBase()}/${encodeURIComponent(commentId)}/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ message, access_token: account.access_token }),
        signal: AbortSignal.timeout(30_000),
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as Json;
      if (!res.ok) return { ok: false, error: graphError(data, "Réponse Instagram refusée.") };
      return { ok: true };
    }
    if (platform === "youtube") {
      const token = await freshYouTubeToken(account);
      const res = await fetch("https://www.googleapis.com/youtube/v3/comments?part=snippet", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          snippet: { parentId: commentId, textOriginal: message },
        }),
        signal: AbortSignal.timeout(30_000),
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as Json;
      if (!res.ok) return { ok: false, error: googleError(data, "Réponse YouTube refusée.") };
      return { ok: true };
    }
    return {
      ok: false,
      error: "La réponse aux commentaires LinkedIn n'est pas disponible avec l'API gratuite.",
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Erreur réseau." };
  }
}

/* ---------- Statistiques réelles ---------- */

export async function getPostAnalytics(
  account: SocialAccount,
  remoteId: string,
): Promise<{ ok: boolean; reach: number; engagement: number }> {
  const token = account.access_token;
  if (!token) return { ok: false, reach: 0, engagement: 0 };
  const number = (value: unknown) => {
    const num = typeof value === "number" ? value : Number(value);
    return Number.isFinite(num) ? num : 0;
  };
  try {
    if (account.platform === "facebook") {
      const res = await fetch(
        `${graphBase()}/${encodeURIComponent(remoteId)}?fields=likes.summary(true),comments.summary(true),shares&access_token=${encodeURIComponent(token)}`,
        { signal: AbortSignal.timeout(20_000), cache: "no-store" },
      );
      const data = (await res.json().catch(() => ({}))) as Json;
      if (!res.ok) return { ok: false, reach: 0, engagement: 0 };
      const likes = asRecord(data.likes);
      const comments = asRecord(data.comments);
      const shares = asRecord(data.shares);
      let reach = 0;
      try {
        const insightsRes = await fetch(
          `${graphBase()}/${encodeURIComponent(remoteId)}/insights?metric=post_impressions&access_token=${encodeURIComponent(token)}`,
          { signal: AbortSignal.timeout(15_000), cache: "no-store" },
        );
        const insights = (await insightsRes.json().catch(() => ({}))) as Json;
        const first = Array.isArray(insights.data) ? asRecord((insights.data as Json[])[0]) : null;
        const values = Array.isArray(first?.values) ? (first.values as Json[]) : [];
        const value = asRecord(values[values.length - 1])?.value;
        if (insightsRes.ok) reach = number(value);
      } catch {
        reach = 0;
      }
      const engagement =
        number(asRecord(likes?.summary)?.total_count) +
        number(asRecord(comments?.summary)?.total_count) +
        number(shares?.count);
      return { ok: true, reach, engagement };
    }
    if (account.platform === "instagram") {
      const res = await fetch(
        `${graphBase()}/${encodeURIComponent(remoteId)}?fields=like_count,comments_count&access_token=${encodeURIComponent(token)}`,
        { signal: AbortSignal.timeout(20_000), cache: "no-store" },
      );
      const data = (await res.json().catch(() => ({}))) as Json;
      if (!res.ok) return { ok: false, reach: 0, engagement: 0 };
      let reach = 0;
      try {
        const insightsRes = await fetch(
          `${graphBase()}/${encodeURIComponent(remoteId)}/insights?metric=reach&access_token=${encodeURIComponent(token)}`,
          { signal: AbortSignal.timeout(15_000), cache: "no-store" },
        );
        const insights = (await insightsRes.json().catch(() => ({}))) as Json;
        const first = Array.isArray(insights.data) ? asRecord((insights.data as Json[])[0]) : null;
        const values = Array.isArray(first?.values) ? (first.values as Json[]) : [];
        const value = asRecord(values[values.length - 1])?.value;
        if (insightsRes.ok) reach = number(value);
      } catch {
        reach = 0;
      }
      return {
        ok: true,
        reach,
        engagement: number(data.like_count) + number(data.comments_count),
      };
    }
    if (account.platform === "linkedin") {
      const res = await fetch(
        `https://api.linkedin.com/v2/socialActions/${encodeURIComponent(remoteId)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "LinkedIn-Version": linkedinVersion(),
            "X-Restli-Protocol-Version": "2.0.0",
          },
          signal: AbortSignal.timeout(20_000),
          cache: "no-store",
        },
      );
      const data = (await res.json().catch(() => ({}))) as Json;
      if (!res.ok) return { ok: false, reach: 0, engagement: 0 };
      const likes = asRecord(data.likesSummary);
      const comments = asRecord(data.commentsSummary);
      return {
        ok: true,
        reach: 0,
        engagement: number(likes?.totalLikes) + number(comments?.totalComments),
      };
    }
    if (account.platform === "youtube") {
      const ytToken = await freshYouTubeToken(account);
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(remoteId)}`,
        {
          headers: { Authorization: `Bearer ${ytToken}` },
          signal: AbortSignal.timeout(20_000),
          cache: "no-store",
        },
      );
      const data = (await res.json().catch(() => ({}))) as Json;
      if (!res.ok) return { ok: false, reach: 0, engagement: 0 };
      const items = Array.isArray(data.items) ? (data.items as Json[]) : [];
      const stats = asRecord(items[0]?.statistics);
      if (!stats) return { ok: false, reach: 0, engagement: 0 };
      return {
        ok: true,
        reach: number(stats.viewCount),
        engagement: number(stats.likeCount) + number(stats.commentCount),
      };
    }
    return { ok: false, reach: 0, engagement: 0 };
  } catch {
    return { ok: false, reach: 0, engagement: 0 };
  }
}
