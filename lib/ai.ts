import "server-only";
import type { Settings } from "./types";

const DEFAULT_MODEL = "gemini-2.5-flash";

export function aiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

export function aiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

async function chat(system: string, user: string, maxTokens = 1024): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(aiModel())}:generateContent`,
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
            temperature: 0.8,
            maxOutputTokens: maxTokens,
          },
        }),
        signal: AbortSignal.timeout(30_000),
        cache: "no-store",
      },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = (data.candidates?.[0]?.content?.parts ?? [])
      .map((part) => (typeof part.text === "string" ? part.text : ""))
      .join("")
      .trim();
    return text || null;
  } catch {
    return null;
  }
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
  const aiContent = await chat(system, user, 1600);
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
  const aiReply = await chat(system, `Comment from ${author}: "${body}"`, 800);
  if (!aiReply) return null;
  return aiReply.replace(/^["']|["']$/g, "").trim() || null;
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
