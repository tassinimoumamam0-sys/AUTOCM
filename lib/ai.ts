import "server-only";
import type { Asset, Settings } from "./types";
import { envValue } from "./env";
import { getAsset, getUserApiKeys } from "./data";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
// Modèles essayés dans l'ordre : un modèle retiré (404) bascule sur le suivant.
const FALLBACK_MODELS = ["gemini-flash-lite-latest", "gemini-3.5-flash"];

export function aiModel(): string {
  return envValue("GEMINI_MODEL") || DEFAULT_MODEL;
}

export function aiConfigured(): boolean {
  return Boolean(envValue("GEMINI_API_KEY"));
}

/** Clé Gemini de l'utilisateur (Réglages › Clés API), sinon clé du serveur. */
async function geminiKeyForUser(userId: string): Promise<string> {
  if (userId) {
    try {
      const keys = await getUserApiKeys(userId);
      if (keys.gemini) return keys.gemini;
    } catch {
      // Repli sur la clé du serveur si la lecture échoue.
    }
  }
  return envValue("GEMINI_API_KEY");
}

/** Vrai si une clé Gemini est disponible : clé personnelle de l'utilisateur ou clé du serveur. */
export async function aiConfiguredForUser(userId: string): Promise<boolean> {
  return Boolean(await geminiKeyForUser(userId));
}

async function chat(
  system: string,
  user: string,
  maxTokens = 1024,
  json = false,
  apiKey = "",
): Promise<string | null> {
  if (!apiKey) return null;
  const models = [aiModel(), ...FALLBACK_MODELS].filter(
    (model, i, all) => model && all.indexOf(model) === i,
  );
  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: user }] }],
            generationConfig: {
              temperature: json ? 0.75 : 0.8,
              maxOutputTokens: maxTokens,
              ...(json ? { responseMimeType: "application/json" } : {}),
            },
          }),
          signal: AbortSignal.timeout(45_000),
          cache: "no-store",
        },
      );
      if (!response.ok) {
        // Modèle retiré ou inconnu : essayer le modèle suivant.
        if (response.status === 404 || response.status === 400) continue;
        return null;
      }
      const data = (await response.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = (data.candidates?.[0]?.content?.parts ?? [])
        .map((part) => (typeof part.text === "string" ? part.text : ""))
        .join("")
        .trim();
      if (text) return text;
    } catch {
      // Essai du modèle suivant.
    }
  }
  return null;
}

function topicLine(settings: Settings, index: number): string {
  const topics = settings.topics
    .split(/[,;\n]/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (topics.length > 0) return topics[index % topics.length];
  return settings.activity || settings.brand_name;
}

type Mix = "educational" | "entertaining" | "promotional" | "behind";

function pickMix(settings: Settings, slot: number): Mix {
  const weighted: { key: Mix; weight: number }[] = [
    { key: "educational", weight: settings.mix_educational },
    { key: "entertaining", weight: settings.mix_entertaining },
    { key: "promotional", weight: settings.mix_promotional },
    { key: "behind", weight: settings.mix_behind },
  ];
  const total = weighted.reduce((s, w) => s + Math.max(0, w.weight), 0);
  if (total <= 0) return "educational";
  let cursor = (slot * 37 + new Date().getDate()) % total;
  for (const item of weighted) {
    cursor -= Math.max(0, item.weight);
    if (cursor < 0) return item.key;
  }
  return "educational";
}

function bannedList(settings: Settings): string[] {
  return settings.banned_words
    .split(/[,;\n]/)
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean);
}

function cleanContent(settings: Settings, content: string): string {
  let out = content;
  for (const word of bannedList(settings)) {
    if (!word) continue;
    const regex = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
    out = out.replace(regex, "");
  }
  return out.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

/** Retourne le texte généré par Gemini, ou null si la clé manque ou si l'API échoue. */
export async function generatePostContent(
  settings: Settings,
  slot: number,
): Promise<string | null> {
  const mix = pickMix(settings, slot);
  const topic = topicLine(settings, slot);
  const lang = settings.language === "en" ? "English" : "French";
  const system = `You are the autonomous social media writer for the brand "${settings.brand_name}".
Write in ${lang}. Tone: ${settings.tone}. Goal: ${settings.goal}. Post type: ${mix}.
Hard rules: never invent prices, promotions, dates, statistics, awards, addresses or facts. Use only the brand context below. Never mention forbidden words. Keep it human, concrete and free of clichés.
Brand activity: ${settings.activity}. Description: ${settings.description}. Audience: ${settings.audience}. Website: ${settings.website}.
Allowed topics: ${settings.topics || "the brand activity"}. Forbidden words: ${settings.banned_words || "none"}.
Length: ${settings.post_length}. Emojis: ${settings.emojis ? "yes, at most two" : "no"}. Hashtags: ${settings.hashtags ? "2 or 3 relevant hashtags at the end" : "none"}.
Reply with only the post text.`;
  const user = `Write one ${mix} post about "${topic}". End with a call to action suited to the "${settings.goal}" goal.`;
  const aiContent = await chat(system, user, 1600, false, await geminiKeyForUser(settings.user_id));
  if (!aiContent) return null;
  const cleaned = cleanContent(settings, aiContent);
  return cleaned || null;
}

/** Retourne la réponse générée par Gemini, ou null si la clé manque ou si l'API échoue. */
export async function generateReply(
  settings: Settings,
  author: string,
  body: string,
): Promise<string | null> {
  const system = `You write short, warm public replies for the brand "${settings.brand_name}" (${settings.activity}).
Tone: ${settings.tone}. Language: ${settings.language === "en" ? "English" : "French"}.
Rules: never invent facts, prices, dates or commitments. Thank the person, answer only if the answer is obvious from the context. Max 2 sentences, no hashtags.
Brand context: ${settings.description}. Reply rules: ${settings.reply_rules || "be polite and helpful"}.`;
  const aiReply = await chat(
    system,
    `Comment from ${author}: "${body}"`,
    800,
    false,
    await geminiKeyForUser(settings.user_id),
  );
  if (!aiReply) return null;
  return aiReply.replace(/^["']|["']$/g, "").trim() || null;
}

export type VideoScriptScene = { narration: string; visual_query: string };

export type VideoScript = {
  topic: string;
  title: string;
  description: string;
  tags: string[];
  scenes: VideoScriptScene[];
};

function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const candidates = [cleaned];
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) candidates.push(cleaned.slice(start, end + 1));
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const value = JSON.parse(candidate) as unknown;
      if (value && typeof value === "object" && !Array.isArray(value)) {
        return value as Record<string, unknown>;
      }
    } catch {
      // Essai suivant.
    }
  }
  return null;
}

/**
 * Génère avec Gemini le sujet, le titre, la description, les tags et le script
 * complet (scènes + requêtes visuelles) d'une vidéo YouTube de 2 à 3 minutes.
 * Retourne null si la clé manque, si Gemini échoue ou si la réponse est inexploitable.
 */
export async function generateVideoScript(
  settings: Settings,
  slot = 0,
): Promise<VideoScript | null> {
  const topic = topicLine(settings, slot);
  const lang = settings.language === "en" ? "English" : "French";
  const mix = pickMix(settings, slot);
  const system = `You write YouTube video scripts for the brand "${settings.brand_name}".
Write in ${lang}. Tone: ${settings.tone}. Goal: ${settings.goal}. Video type: ${mix}.
Hard rules: never invent prices, promotions, dates, statistics, awards, addresses, partnerships or facts. Use only the brand context below. Never mention forbidden words. Keep each scene concrete, simple and useful.
Brand activity: ${settings.activity}. Description: ${settings.description}. Audience: ${settings.audience}. Website: ${settings.website}.
Allowed topics: ${settings.topics || settings.activity}. Forbidden words: ${settings.banned_words || "none"}.
The whole narration must last 2 to 3 minutes when read aloud: 7 to 9 scenes, each scene 35 to 50 words, total 350 to 430 words.`;
  const user = `Create one ${lang} YouTube video for "${settings.brand_name}" about "${topic}".
Respond with ONLY a JSON object with this exact shape:
{
  "topic": "short video subject",
  "title": "video title, max 90 characters, no clickbait",
  "description": "2 to 4 sentences describing the video, then up to 3 relevant hashtags",
  "tags": ["5 to 8 short tags"],
  "scenes": [
    { "narration": "35 to 50 words read by the voice-over", "visual_query": "2 to 4 English keywords for a free stock video or photo" }
  ]
}
Use 7 to 9 scenes. Give each visual_query in English, concrete and filmable (e.g. "team working office", "city sunrise timelapse").`;
  const raw = await chat(system, user, 8192, true, await geminiKeyForUser(settings.user_id));
  if (!raw) return null;
  const parsed = parseJsonObject(raw);
  if (!parsed) return null;

  const title = cleanContent(settings, typeof parsed.title === "string" ? parsed.title : "").slice(0, 100);
  const description = cleanContent(
    settings,
    typeof parsed.description === "string" ? parsed.description : "",
  ).slice(0, 4900);
  const tags = (Array.isArray(parsed.tags) ? parsed.tags : [])
    .map((tag) => cleanContent(settings, String(tag ?? "")).slice(0, 30))
    .filter(Boolean)
    .slice(0, 10);
  const scenes: VideoScriptScene[] = [];
  const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
  for (const item of rawScenes) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const narration = cleanContent(settings, typeof record.narration === "string" ? record.narration : "");
    if (narration.length <= 20) continue;
    const visualQuery =
      String(record.visual_query ?? record.visualQuery ?? settings.activity ?? "business")
        .replace(/[^\p{L}\p{N}\s-]/gu, " ")
        .trim()
        .slice(0, 80) || "business";
    scenes.push({ narration, visual_query: visualQuery });
    if (scenes.length >= 12) break;
  }
  if (scenes.length < 3) return null;

  const cleanTopic =
    cleanContent(settings, typeof parsed.topic === "string" && parsed.topic.trim() ? parsed.topic : topic) || topic;
  const brandFallback = settings.brand_name || "AutoCM";
  return {
    topic: cleanTopic.slice(0, 200),
    title: title || brandFallback,
    description: description || title || brandFallback,
    tags,
    scenes,
  };
}

/* ---------- Photos IA avec avatar ---------- */

const AVATAR_ENVIRONMENTS = [
  "dans un bureau lumineux et moderne",
  "dans une rue animée en ville, en journée",
  "dans un café chaleureux, près de la fenêtre",
  "dans un atelier de travail créatif",
  "dans un parc verdoyant au soleil",
  "dans un studio photo épuré",
  "sur une terrasse au coucher du soleil",
  "dans une bibliothèque calme",
  "dans un espace de coworking contemporain",
  "sur un marché coloré et vivant",
  "devant un mur de briques en extérieur",
  "dans une cuisine lumineuse",
];

function parseImageDataUrl(dataUrl: string): { mime: string; data: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl);
  if (!match) return null;
  return { mime: match[1], data: match[2] };
}

/**
 * Génère une photo IA du même avatar dans un nouvel environnement (rotation à chaque post).
 * Utilise la clé Gemini de l'utilisateur et l'image d'avatar en référence si elle existe.
 * Retourne `error` si Gemini refuse (quota, facturation, modèle indisponible).
 */
export async function generateAvatarImage(
  settings: Settings,
  opts: { slot: number },
): Promise<{ dataUrl: string | null; mime: string; error?: string }> {
  const apiKey = await geminiKeyForUser(settings.user_id);
  if (!apiKey) return { dataUrl: null, mime: "", error: "clé API Gemini manquante" };

  let avatar: Asset | null = null;
  if (settings.avatar_asset_id) {
    avatar = await getAsset(settings.user_id, settings.avatar_asset_id);
  }
  const reference =
    avatar && /^image\/(jpeg|png|webp)$/i.test(avatar.mime) ? parseImageDataUrl(avatar.data_url) : null;

  const day = Math.floor(Date.now() / 86_400_000);
  const index =
    ((Math.abs(opts.slot) + day) % AVATAR_ENVIRONMENTS.length + AVATAR_ENVIRONMENTS.length) %
    AVATAR_ENVIRONMENTS.length;
  const environment = AVATAR_ENVIRONMENTS[index];
  const lang = settings.language === "en" ? "English" : "French";
  const brand = settings.brand_name || "AutoCM";
  const activity = settings.activity || brand;
  const avatarDescription =
    settings.avatar_prompt.trim() ||
    (reference ? "the character shown in the reference image" : `a friendly character representing ${brand}`);

  const system = `You create photorealistic social media photos for the brand "${brand}" (${activity}). Follow the avatar strictly: the same character must look identical across images (same face, hair, skin tone, body, age, outfit style). Never change the avatar identity. Only the background and environment change. No text, no logo, no watermark. Vertical 4:5 photo, sharp focus, natural light, high quality.`;
  const parts: Record<string, unknown>[] = [];
  if (reference) {
    parts.push({ inlineData: { mimeType: reference.mime, data: reference.data } });
  }
  parts.push({
    text: `${reference ? "Use the reference image as the exact same avatar. " : ""}Avatar: ${avatarDescription}. Create one new photo of this same avatar ${environment}, natural pose, composition suited to a social media post for "${activity}" (${lang}). Keep the avatar identity identical.`,
  });

  const models = [
    envValue("GEMINI_IMAGE_MODEL"),
    "gemini-2.5-flash-image",
    "gemini-3.1-flash-image",
    "gemini-nano-banana-2.1",
    "gemini-nano-banana-3",
  ].filter((model, i, all) => model && all.indexOf(model) === i);

  let lastError = "";
  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts }],
            generationConfig: { responseModalities: ["TEXT", "IMAGE"], temperature: 0.9 },
          }),
          signal: AbortSignal.timeout(90_000),
          cache: "no-store",
        },
      );
      if (!response.ok) {
        const detail = (await response.text().catch(() => "")).slice(0, 300);
        if (response.status === 429) {
          lastError =
            "quota Gemini images atteint : la génération d'images n'est pas gratuite et demande la facturation activée sur votre clé Gemini";
          break;
        }
        lastError = `Gemini image HTTP ${response.status}${detail ? ` : ${detail}` : ""}`;
        // Modèle inconnu ou non pris en charge : essayer le suivant. Autre refus : arrêter.
        if (response.status === 404 || response.status === 400) continue;
        break;
      }
      const data = (await response.json().catch(() => ({}))) as {
        candidates?: {
          content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] };
        }[];
      };
      const image = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
      if (image?.data) {
        const mime = image.mimeType || "image/png";
        return { dataUrl: `data:${mime};base64,${image.data}`, mime };
      }
      lastError = "Réponse Gemini sans image";
    } catch (error) {
      lastError = error instanceof Error ? error.message : "erreur réseau";
    }
  }
  return { dataUrl: null, mime: "", error: lastError || "génération d'image impossible" };
}

const SENSITIVE: { pattern: RegExp; reason: string }[] = [
  { pattern: /\b(prix|tarif|combien|coût|cout|devis|facture|remboursement)\b/i, reason: "Prix ou facturation" },
  { pattern: /\b(plainte|réclamation|reclamation|scandale|inadmissible|nul|arnaque)\b/i, reason: "Plainte client" },
  { pattern: /\b(avocat|juridique|tribunal|poursuite|légal|legal)\b/i, reason: "Question juridique" },
  { pattern: /\b(politique|élection|election|président|president|gouvernement|grève|greve)\b/i, reason: "Sujet politique" },
  { pattern: /\b(santé|sante|médicament|medicament|maladie|suicide|urgence)\b/i, reason: "Sujet sensible" },
  { pattern: /\b(raciste|sexiste|harcèlement|harcelement|discrimination)\b/i, reason: "Contenu haineux" },
  { pattern: /\b(rembours|garantie|litige|erreur de commande)\b/i, reason: "Litige ou garantie" },
];

export function assessSensitivity(
  body: string,
  settings: Settings,
): { needsApproval: boolean; reason: string | null } {
  const custom = settings.escalation_cases
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const item of custom) {
    if (body.toLowerCase().includes(item.toLowerCase())) {
      return { needsApproval: true, reason: `Règle personnalisée : ${item}` };
    }
  }
  for (const rule of SENSITIVE) {
    if (rule.pattern.test(body)) return { needsApproval: true, reason: rule.reason };
  }
  if (body.includes("?") && body.length > 220) {
    return { needsApproval: true, reason: "Question complexe" };
  }
  return { needsApproval: false, reason: null };
}
