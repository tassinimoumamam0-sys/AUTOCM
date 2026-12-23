import "server-only";
import { envValue } from "./env";
import { getAsset, getUserApiKeys } from "./data";
import type { Settings } from "./types";
import { contentHash, checkTextPolicy } from "../scripts/agents/qa.mjs";
import { runImagePostPipeline } from "../scripts/agents/orchestrator.mjs";
import { resolveVideoSpec } from "../scripts/agents/platform-rules.mjs";

/** Mode simulation : réglage utilisateur ou variable globale AGENTS_DRY_RUN=1. */
export function isDryRun(settings: Pick<Settings, "dry_run">): boolean {
  return settings.dry_run === 1 || envValue("AGENTS_DRY_RUN") === "1";
}

export function previewVideoSpec(settings: Pick<Settings, "video_duration" | "video_aspect">): {
  durationSeconds: number;
  aspect: string;
  width: number;
  height: number;
  notice: string;
  clamped: boolean;
} {
  return resolveVideoSpec({
    platform: "youtube",
    durationSeconds: settings.video_duration || 60,
    aspect: settings.video_aspect || "",
  });
}

/** Référence d'avatar (data URL) pour la génération d'images cohérentes avec Nova. */
export async function avatarReference(userId: string, settings: Settings): Promise<string> {
  if (!settings.avatar_asset_id) return "";
  const asset = await getAsset(userId, settings.avatar_asset_id);
  if (!asset || !/^image\/(jpeg|png|webp)$/i.test(asset.mime)) return "";
  return asset.data_url;
}

export function brandFromSettings(settings: Settings, avatarDataUrl = ""): Record<string, unknown> {
  return {
    brand_name: settings.brand_name,
    name: settings.brand_name,
    activity: settings.activity,
    description: settings.description,
    audience: settings.audience,
    tone: settings.tone,
    language: settings.language,
    topics: settings.topics,
    banned_words: settings.banned_words,
    goal: settings.goal,
    mode: settings.mode,
    image_style: settings.image_style,
    video_duration: settings.video_duration,
    video_aspect: settings.video_aspect,
    timezone: settings.timezone,
    preferred_times: settings.preferred_times.split(",").map((t) => t.trim()).filter(Boolean),
    allowed_days: settings.allowed_days.split(",").map((d) => Number(d)).filter((d) => Number.isFinite(d)),
    image_provider: envValue("IMAGE_PROVIDER"),
    voice: envValue("TTS_VOICE"),
    avatar_data_url: avatarDataUrl,
  };
}

/** Contrôle qualité (Agent 9) d'un texte avant planification / publication. */
export function qualifyTextPost(input: {
  settings: Settings;
  content: string;
  platforms: string;
  recentTexts: string[];
}): { ok: boolean; verdict: "pass" | "revise" | "block"; reasons: string[]; hash: string } {
  const raw = checkTextPolicy({
    text: input.content,
    platforms: input.platforms,
    settings: {
      brand_name: input.settings.brand_name,
      banned_words: input.settings.banned_words,
      language: input.settings.language,
    },
    recentTexts: input.recentTexts,
    recentHashes: input.recentTexts.map((t) => contentHash(t)),
  }) as { ok: boolean; verdict: string; reasons?: unknown[]; hash?: string };
  const verdict = raw.verdict === "pass" || raw.verdict === "revise" || raw.verdict === "block" ? raw.verdict : "revise";
  return {
    ok: raw.ok === true,
    verdict,
    reasons: Array.isArray(raw.reasons) ? raw.reasons.map((r) => String(r)) : [],
    hash: typeof raw.hash === "string" ? raw.hash : "",
  };
}

/**
 * Agent 5 + 3 + 9 : carrousel d'images IA cohérentes avec l'avatar/Nova,
 * nombre d'images et style choisis par l'utilisateur, avec repli PNG local gratuit.
 */
export async function generateCarouselForUser(input: {
  settings: Settings;
  userId: string;
  slot: number;
  topic: string;
  recentTexts: string[];
}): Promise<{
  content: string;
  assetDataUrls: { dataUrl: string; mime: string; name: string }[];
  qaVerdict: string;
  qaReasons: string[];
  style: string;
  count: number;
  hash: string;
}> {
  const { settings, userId } = input;
  const avatar = await avatarReference(userId, settings);
  let geminiKey = "";
  try {
    geminiKey = (await getUserApiKeys(userId)).gemini;
  } catch {
    // Clé serveur en repli.
  }
  const dryRun = isDryRun(settings);
  const allowPaid = !dryRun && envValue("AGENTS_ALLOW_PAID_IMAGES") !== "0";
  const result = (await runImagePostPipeline({
    brand: brandFromSettings(settings, avatar),
    count: settings.image_count || 3,
    style: settings.image_style || "photorealiste",
    topic: input.topic,
    platform: "youtube",
    aspect: settings.video_aspect === "9:16" ? "9:16" : "4:5",
    apiKey: geminiKey,
    referenceDataUrl: avatar,
    provider: envValue("IMAGE_PROVIDER"),
    dryRun,
    recentTexts: input.recentTexts,
    allowPaidImages: allowPaid,
  })) as {
    content?: string;
    hash?: string;
    qa?: { verdict?: string; reasons?: unknown[] };
    carousel?: { style?: string; slides?: { dataUrl: string; mime?: string; index?: number }[] };
  };
  const slides = Array.isArray(result.carousel?.slides) ? result.carousel.slides : [];
  return {
    content: String(result.content || input.topic),
    assetDataUrls: slides.map((slide) => ({
      dataUrl: slide.dataUrl,
      mime: slide.mime || "image/png",
      name: `Image IA ${input.slot + 1}.${(slide.index ?? 0) + 1}`,
    })),
    qaVerdict: String(result.qa?.verdict || "revise"),
    qaReasons: Array.isArray(result.qa?.reasons) ? result.qa.reasons.map((r) => String(r)) : [],
    style: String(result.carousel?.style || settings.image_style),
    count: slides.length,
    hash: String(result.hash || ""),
  };
}
