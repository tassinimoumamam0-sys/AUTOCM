import "server-only";
import type { Settings } from "./types";
import { envValue } from "./env";
import { getUserApiKeys } from "./data";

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
  const retryable = new Set([408, 425, 500, 502, 503, 504]);
  for (const model of models) {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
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
          if (response.status === 404 || response.status === 400) break;
          if (response.status === 429) return null;
          if (retryable.has(response.status) && attempt < 3) {
            await new Promise((r) => setTimeout(r, 800 * Math.pow(2, attempt - 1)));
            continue;
          }
          break;
        }
        const data = (await response.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const text = (data.candidates?.[0]?.content?.parts ?? [])
          .map((part) => (typeof part.text === "string" ? part.text : ""))
          .join("")
          .trim();
        if (text) return text;
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 800 * Math.pow(2, attempt - 1)));
          continue;
        }
        break;
      } catch {
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 800 * Math.pow(2, attempt - 1)));
          continue;
        }
        break;
      }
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

/* ---------- Photos IA avec avatar : déléguées aux services cloud gratuits ---------- */
// La génération d'images payante par Gemini a été retirée. Les images utilisent désormais
// Pollinations (gratuit, sans clé) puis Hugging Face (HF_TOKEN). Voir scripts/agents/visual.mjs.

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
