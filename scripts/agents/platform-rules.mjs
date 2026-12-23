/**
 * Profils des plateformes : format, durée, légende, hashtags, images.
 * Utilisé par tous les agents pour adapter un contenu à la plateforme cible.
 */
export const DURATION_PRESETS = [15, 30, 60, 90, 180, 300];

export const PLATFORM_PROFILES = {
  youtube: {
    label: "YouTube",
    minDuration: 8,
    maxDuration: 600,
    defaultDuration: 60,
    defaultAspect: "16:9",
    titleMax: 100,
    descriptionMax: 4900,
    hashtagsMax: 3,
    tagsMax: 10,
    imagesMax: 10,
    supportsVideo: true,
    supportsCarousel: false,
    supportsText: true,
  },
  youtube_shorts: {
    label: "YouTube Shorts",
    minDuration: 8,
    maxDuration: 180,
    defaultDuration: 30,
    defaultAspect: "9:16",
    titleMax: 100,
    descriptionMax: 4900,
    hashtagsMax: 3,
    tagsMax: 10,
    imagesMax: 10,
    supportsVideo: true,
    supportsCarousel: false,
    supportsText: true,
  },
  tiktok: {
    label: "TikTok",
    minDuration: 5,
    maxDuration: 600,
    defaultDuration: 30,
    defaultAspect: "9:16",
    titleMax: 100,
    descriptionMax: 2200,
    hashtagsMax: 5,
    tagsMax: 8,
    imagesMax: 10,
    supportsVideo: true,
    supportsCarousel: true,
    supportsText: true,
  },
  facebook_reel: {
    label: "Facebook Reels",
    minDuration: 3,
    maxDuration: 90,
    defaultDuration: 30,
    defaultAspect: "9:16",
    titleMax: 100,
    descriptionMax: 2200,
    hashtagsMax: 3,
    tagsMax: 8,
    imagesMax: 10,
    supportsVideo: true,
    supportsCarousel: true,
    supportsText: true,
  },
  instagram_reel: {
    label: "Instagram Reels",
    minDuration: 3,
    maxDuration: 90,
    defaultDuration: 30,
    defaultAspect: "9:16",
    titleMax: 100,
    descriptionMax: 2200,
    hashtagsMax: 5,
    tagsMax: 8,
    imagesMax: 10,
    supportsVideo: true,
    supportsCarousel: true,
    supportsText: true,
  },
  facebook: {
    label: "Facebook",
    minDuration: 3,
    maxDuration: 600,
    defaultDuration: 30,
    defaultAspect: "9:16",
    titleMax: 100,
    descriptionMax: 5000,
    hashtagsMax: 3,
    tagsMax: 8,
    imagesMax: 10,
    supportsVideo: true,
    supportsCarousel: true,
    supportsText: true,
  },
  instagram: {
    label: "Instagram",
    minDuration: 3,
    maxDuration: 600,
    defaultDuration: 30,
    defaultAspect: "9:16",
    titleMax: 100,
    descriptionMax: 2200,
    hashtagsMax: 5,
    tagsMax: 8,
    imagesMax: 10,
    supportsVideo: true,
    supportsCarousel: true,
    supportsText: false,
  },
  linkedin: {
    label: "LinkedIn",
    minDuration: 3,
    maxDuration: 600,
    defaultDuration: 60,
    defaultAspect: "16:9",
    titleMax: 120,
    descriptionMax: 3000,
    hashtagsMax: 3,
    tagsMax: 8,
    imagesMax: 10,
    supportsVideo: true,
    supportsCarousel: false,
    supportsText: true,
  },
};

/** Normalise une clé de plateforme (youtube + 9:16 = Shorts, instagram + 9:16 = Reels). */
export function profileFor(platform = "youtube", aspect = "") {
  if (platform === "instagram" && aspect === "9:16") return PLATFORM_PROFILES.instagram_reel;
  if (platform === "facebook" && aspect === "9:16") return PLATFORM_PROFILES.facebook_reel;
  if (platform === "youtube_shorts") return PLATFORM_PROFILES.youtube_shorts;
  if (platform === "tiktok" || platform === "youtube" || platform === "instagram" || platform === "facebook") {
    // Les formats verticaux longs restent acceptés (YouTube vertical, TikTok 10 min, etc.).
    return PLATFORM_PROFILES[platform];
  }
  return PLATFORM_PROFILES[platform] || PLATFORM_PROFILES.youtube;
}

/**
 * Résout le format vidéo exact demandé par l'utilisateur.
 * La durée est bornée par les limites de la plateforme ; le dépassement est signalé, jamais silencieux.
 * @param {{ platform?: string, durationSeconds?: number, aspect?: string, fps?: number }} [opts]
 * @returns {{ platform: string, label: string, aspect: string, width: number, height: number, fps: number, durationSeconds: number, requestedDuration: number, clamped: boolean, notice: string, profile: any }}
 */
export function resolveVideoSpec(opts = {}) {
  const { platform = "youtube", durationSeconds = 60, aspect = "", fps = 30 } = opts || {};
  const profile = profileFor(platform, aspect);
  const chosenAspect = aspect === "16:9" || aspect === "9:16" ? aspect : profile.defaultAspect;
  const requested = Number(durationSeconds);
  const base = Number.isFinite(requested) && requested > 0 ? Math.round(requested) : profile.defaultDuration;
  const duration = Math.min(profile.maxDuration, Math.max(profile.minDuration, base));
  const clamped = duration !== base;
  const vertical = chosenAspect === "9:16";
  const longSide = vertical ? 1920 : 1080;
  const shortSide = vertical ? 1080 : 1920;
  const [w0, h0] = chosenAspect === "9:16" ? [1080, 1920] : [1920, 1080];
  return {
    platform,
    label: platform === "youtube" && chosenAspect === "9:16" ? `${profile.label} (Shorts / vertical)` : profile.label,
    aspect: chosenAspect,
    width: w0 || shortSide,
    height: h0 || longSide,
    fps,
    durationSeconds: duration,
    requestedDuration: base,
    clamped,
    notice: clamped
      ? `Durée demandée ${base} s ramenée à ${duration} s (limites ${profile.label} : ${profile.minDuration}-${profile.maxDuration} s).`
      : "",
    profile,
  };
}

export function normalizeImageCount(value, platform = "youtube") {
  const profile = profileFor(platform);
  const max = Math.max(1, Math.min(10, profile.imagesMax || 10));
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(max, n);
}

export const IMAGE_STYLES = [
  "photorealiste",
  "illustration",
  "cinematique",
  "minimaliste",
  "vibrant",
  "aquarelle",
];

export function normalizeStyle(style) {
  const value = String(style || "").trim().toLowerCase();
  return IMAGE_STYLES.includes(value) ? value : "photorealiste";
}

export const STYLE_PROMPTS = {
  photorealiste: "photographie réaliste, objectif 35 mm, lumière naturelle, profondeur de champ",
  illustration: "illustration numérique propre, contours nets, couleurs vives, style éditorial",
  cinematique: "plan cinématographique, éclairage dramatique, contraste riche, format large",
  minimaliste: "composition minimaliste, grand espace négatif, deux ou trois couleurs, épuré",
  vibrant: "couleurs saturées et énergiques, contraste fort, ambiance pop",
  aquarelle: "peinture à l'aquarelle, textures douces, bords estompés, papier visible",
};
