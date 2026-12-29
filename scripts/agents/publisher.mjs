/**
 * Agent 8 — SEO & Distribution (Publisher).
 * Titres, descriptions, tags bornés par plateforme ; créneau de planification (heures, fuseau,
 * fréquence) ; file d'attente avec reprise (backoff) ; respect du mode brouillon et du dry-run.
 */
import { profileFor } from "./platform-rules.mjs";

export function stripTrailingHashtags(text) {
  return String(text || "")
    .replace(/(\s+#[\p{L}\p{N}_]+)+\s*$/gu, "")
    .trim();
}

export function extractHashtags(text) {
  return (String(text || "").match(/#[\p{L}\p{N}_]+/gu) || []).map((t) => t.slice(1));
}

export function buildSeoMetadata({ script = {}, spec = null, brand = {} } = {}) {
  const profile = spec?.profile || profileFor("youtube");
  const title = String(script.title || brand.brand_name || "AutoCM").replace(/\s+/g, " ").trim().slice(0, profile.titleMax);
  const baseDescription = stripTrailingHashtags(script.description || title);
  const tagPool = [
    ...extractHashtags(script.description || ""),
    ...(Array.isArray(script.tags) ? script.tags : []),
  ]
    .map((t) => String(t || "").replace(/^#/, "").replace(/[^\p{L}\p{N}_ -]/gu, "").trim())
    .filter(Boolean);
  const tags = [...new Set(tagPool.map((t) => t.slice(0, 30)))].slice(0, profile.tagsMax);
  const hashtags = [...new Set(tagPool.map((t) => t.replace(/\s+/g, "")))].slice(0, profile.hashtagsMax);
  const suffix = hashtags.length > 0 ? `\n\n${hashtags.map((h) => `#${h}`).join(" ")}` : "";
  const room = Math.max(0, profile.descriptionMax - suffix.length);
  const description = `${baseDescription.slice(0, room).trim()}${suffix}`.trim();
  return { title, description, tags, hashtags };
}

/* ---------- Planification (fuseau horaire, heures, jours) ---------- */

function tzOffset(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone,
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return asUtc - date.getTime();
}

/** Convertit une heure locale (dateKey + HH:MM) d'un fuseau en Date UTC. */
export function zonedTimeToUtc(dateKey, time, timeZone = "Europe/Paris") {
  const [year, month, day] = String(dateKey).split("-").map(Number);
  const [hour, minute] = String(time).split(":").map(Number);
  const guess = Date.UTC(year, (month || 1) - 1, day || 1, hour || 0, minute || 0);
  const first = new Date(guess - tzOffset(new Date(guess), timeZone));
  return new Date(guess - tzOffset(first, timeZone));
}

export function localDateKey(date, timeZone = "Europe/Paris") {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function isoWeekday(date, timeZone) {
  const name = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone }).format(date);
  const index = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(name);
  return index === 0 ? 7 : index;
}

/**
 * Calcule le prochain créneau libre après `now`, selon les heures, jours et le fuseau.
 * `skip` permet de sauter N créneaux déjà occupés (file d'attente).
 */
export function computeNextSlot({
  now = new Date(),
  timezone = "Europe/Paris",
  preferredTimes = ["09:00", "18:00"],
  allowedDays = [1, 2, 3, 4, 5, 6, 7],
  skip = 0,
} = {}) {
  const times = (Array.isArray(preferredTimes) ? preferredTimes : String(preferredTimes || "").split(/[,\s]+/))
    .map((t) => String(t).trim())
    .filter((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))
    .sort();
  const validTimes = times.length > 0 ? times : ["09:00", "18:00"];
  const days = new Set(
    (Array.isArray(allowedDays) ? allowedDays : String(allowedDays || "").split(",")).map(Number).filter((n) => n >= 1 && n <= 7),
  );
  const allowed = days.size > 0 ? days : new Set([1, 2, 3, 4, 5, 6, 7]);
  let remaining = Math.max(0, Math.trunc(Number(skip) || 0));
  let dayCursor = new Date(now.getTime());
  for (let guard = 0; guard < 400; guard += 1) {
    const key = localDateKey(dayCursor, timezone);
    if (allowed.has(isoWeekday(dayCursor, timezone))) {
      for (const time of validTimes) {
        const candidate = zonedTimeToUtc(key, time, timezone);
        if (candidate.getTime() > now.getTime()) {
          if (remaining === 0) return candidate.toISOString();
          remaining -= 1;
        }
      }
    }
    dayCursor = new Date(dayCursor.getTime() + 24 * 3600_000);
  }
  return new Date(now.getTime() + 3600_000).toISOString();
}

/* ---------- Publication, brouillon, dry-run, file d'attente ---------- */

/**
 * Prépare l'action de publication pour la plateforme cible.
 * Seule YouTube est publiée automatiquement ; les autres plateformes restent « manuel requis ».
 */
export function planPublish({
  platform = "youtube",
  spec = null,
  dryRun = false,
  draft = false,
  metadata = {},
  scheduleAt = "",
  notes = [],
} = {}) {
  const visibility = draft ? "private" : "public";
  if (platform !== "youtube") {
    const labels = {
      tiktok: "TikTok",
      facebook: "Facebook Reels",
      facebook_reel: "Facebook Reels",
      instagram: "Instagram",
      instagram_reel: "Instagram Reels",
      linkedin: "LinkedIn",
    };
    const label = labels[platform] || platform;
    return {
      platform,
      dryRun: Boolean(dryRun),
      draft: Boolean(draft),
      visibility,
      scheduleAt,
      supported: false,
      manual: true,
      actions: [{ platform, action: dryRun ? "dry-run" : "manual", reason: `${label} : publication automatique non activée (application développeur à valider).` }],
      notes: [...notes, `${label} : publiez le fichier exporté manuellement ou activez l'API dans les réglages.`],
      metadata,
    };
  }
  return {
    platform: "youtube",
    dryRun: Boolean(dryRun),
    draft: Boolean(draft),
    visibility,
    scheduleAt,
    supported: true,
    manual: false,
    actions: [
      {
        platform: "youtube",
        action: dryRun ? "dry-run" : "upload",
        visibility,
        title: metadata.title || "",
        tagsCount: (metadata.tags || []).length,
      },
      ...(spec ? [{ platform: "youtube", action: "thumbnail.set", visibility }] : []),
    ],
    notes,
    metadata,
  };
}

/** Classe une erreur de plateforme : réessayable (429/5xx/réseau) ou définitive. */
export function classifyError(status = 0, message = "") {
  const text = String(message || "");
  // Mauvais chemin ou mauvaise méthode HTTP : réessayer ne corrige rien.
  if (status === 404 || status === 405 || /method not found/i.test(text)) {
    return { retryable: false, reason: "méthode API introuvable (Method not found)" };
  }
  if (!status) return { retryable: true, reason: "erreur réseau" };
  if (status === 429 || status === 408 || status >= 500) return { retryable: true, reason: `HTTP ${status}` };
  if (status === 403 && /quota|rateLimit|dailyLimit/i.test(text)) return { retryable: true, reason: "quota journalier" };
  if (status === 403) return { retryable: false, manual: true, reason: "accès refusé (API en accès pilote ou non autorisée)" };
  return { retryable: false, reason: `HTTP ${status}` };
}

/** Délai de reprise (backoff exponentiel simple) pour la file d'attente. */
export function backoffMs(attempts = 1) {
  const table = [2 * 60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];
  const index = Math.max(0, Math.min(table.length - 1, Math.trunc(Number(attempts) || 1) - 1));
  return table[index];
}

export function nextAttemptAt(attempts, now = Date.now()) {
  return new Date(now + backoffMs(attempts)).toISOString();
}
