/**
 * Agent 2 — Scénariste "Rétention".
 * Structure : hook 0-3 s → tension → rebondissement(s) → CTA / cliffhanger.
 * Respecte la DURÉE EXACTE choisie par l'utilisateur (chaque scène est minutée).
 */
import { resolveVideoSpec } from "./platform-rules.mjs";
import { geminiText, parseJsonLoose } from "./gemini.mjs";
import { WORDS_PER_SECOND } from "./voiceover.mjs";
import { NOVA_CHARACTER_SHEET, environmentFor, novaScenePrompt } from "./nova.mjs";

const BAD_GEMINI = {
  fr: ["Regardez bien", "Et voici le détail qui change tout", "Personne n'en parle", "Le point essentiel", "Gardez cela en tête", "C'est là que tout bascule"],
  en: ["Look closely", "Here is the detail that changes everything", "Nobody talks about it", "The key point", "Keep this in mind", "That is where it turns"],
};

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function cleanText(text, bannedWords = []) {
  let out = String(text || "");
  for (const word of bannedWords) {
    const w = String(word || "").trim();
    if (!w) continue;
    out = out.replace(new RegExp(`\\b${escapeRegex(w)}\\b`, "giu"), "");
  }
  return out.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

export function wordBudget(durationSeconds, language = "fr") {
  const rate = WORDS_PER_SECOND[language === "en" ? "en" : "fr"];
  return Math.max(3, Math.round(Math.max(1, Number(durationSeconds) || 1) * rate));
}

export function sceneCountFor(durationSeconds) {
  const d = Math.max(5, Number(durationSeconds) || 15);
  return Math.max(3, Math.min(12, Math.round(d / 8)));
}

/**
 * Découpe la durée exacte en scènes contiguës (au dixième de seconde près).
 * La somme des durées est strictement égale à la durée cible.
 */
export function allocateScenes(durationSeconds, { language = "fr" } = {}) {
  const total = Math.max(5, Number(durationSeconds) || 15);
  const totalTenths = Math.round(total * 10);
  const count = sceneCountFor(total);
  const rules = {
    hook: { weight: 0.9, maxTenths: 30 },
    tension: { weight: 1.15, maxTenths: Infinity },
    twist: { weight: 1.1, maxTenths: Infinity },
    proof: { weight: 1.0, maxTenths: Infinity },
    cta: { weight: 1.05, maxTenths: Infinity },
  };
  const roles = [];
  if (count === 3) roles.push("hook", "twist", "cta");
  else if (count === 4) roles.push("hook", "tension", "twist", "cta");
  else {
    roles.push("hook", "tension");
    for (let i = 2; i < count - 1; i += 1) roles.push(i % 2 === 0 ? "twist" : "proof");
    roles.push("cta");
  }
  const rawWeights = roles.map((role) => rules[role].weight);
  const weightSum = rawWeights.reduce((a, b) => a + b, 0);
  const rawTenths = rawWeights.map((w) => Math.max(5, Math.round((w / weightSum) * totalTenths)));
  // Le hook ne dépasse jamais 3 s (sauf durées très courtes où il garde sa part).
  if (total >= 15) rawTenths[0] = Math.min(rawTenths[0], 30);
  // Ajuste le reste pour retomber exactement sur totalTenths.
  let diff = totalTenths - rawTenths.reduce((a, b) => a + b, 0);
  const minIndex = total >= 15 ? 1 : 0; // le hook reste borné à 3 s
  let cursor = rawTenths.length - 1;
  let guard = 0;
  while (diff !== 0 && guard < 2000) {
    const dir = diff > 0 ? 1 : -1;
    if (cursor >= minIndex && rawTenths[cursor] + dir >= 5) {
      rawTenths[cursor] += dir;
      diff -= dir;
    }
    cursor = cursor <= minIndex ? rawTenths.length - 1 : cursor - 1;
    guard += 1;
  }
  const rate = WORDS_PER_SECOND[language === "en" ? "en" : "fr"];
  const scenes = [];
  let cursorTenths = 0;
  for (let i = 0; i < count; i += 1) {
    const start = cursorTenths / 10;
    cursorTenths += rawTenths[i];
    const end = i === count - 1 ? total : cursorTenths / 10;
    const duration = Number((end - start).toFixed(2));
    scenes.push({
      index: i,
      role: roles[i],
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
      duration,
      word_target: Math.max(3, Math.round(duration * rate)),
      environment: environmentFor(i),
    });
  }
  return scenes;
}

export function buildScriptPrompt({ brand = {}, trend = null, spec, scenesPlan, fixes = [] } = {}) {
  const langName = brand.language === "en" ? "English" : "French";
  const topic = trend?.title || brand.topics || brand.activity || brand.brand_name || "sujet de marque";
  const banned = brand.banned_words || brand.bannedWords || "none";
  const planLines = scenesPlan
    .map(
      (s) =>
        `- scène ${s.index + 1} [${s.role}] ${s.start.toFixed(1)}s → ${s.end.toFixed(1)}s (${s.duration.toFixed(1)} s, ~${s.word_target} mots)`,
    )
    .join("\n");
  const system = `You are an expert short-form retention scriptwriter for the brand "${brand.brand_name || brand.name || "AutoCM"}" (${brand.activity || ""}).
Write in ${langName}. Tone: ${brand.tone || "professionnel"}. Goal: ${brand.goal || "notoriete"}.
Brand context: ${brand.description || ""}. Audience: ${brand.audience || ""}. Allowed topics: ${brand.topics || brand.activity || ""}. Forbidden words: ${banned || "none"}.
HARD RULES:
- Never invent prices, promotions, dates, statistics, awards, addresses, partnerships or facts. Use only the brand context and the trend title as an angle, never as a verified fact.
- Retention structure: hook in the first 3 seconds, then tension, then a twist (rebondissement), and end with a CTA or cliffhanger.
- Respect the EXACT timing plan below: each scene narration must match its word target (±10%).
- Visual prompts describe the fixed character Nova (${NOVA_CHARACTER_SHEET}) in a concrete, varied environment, no text/logo/watermark.
- No clickbait, no ALL CAPS, no politics, no health claims, no drama targeting a real person.
- Write the narration for a neural voice-over: short natural sentences, easy to read aloud.`;
  const user = `Create one ${langName} ${spec.label} video of EXACTLY ${spec.durationSeconds} seconds about the angle: "${topic}" (trend theme: ${trend?.theme || "marque"}).
Timing plan (do not change it):
${planLines}
Respond with ONLY a JSON object:
{
  "topic": "short subject",
  "title": "max ${spec.profile.titleMax} characters, no clickbait",
  "description": "2 to 4 sentences, then up to ${spec.profile.hashtagsMax} relevant hashtags",
  "tags": ["5 to ${spec.profile.tagsMax} short tags"],
  "hook": "the 0-3s hook sentence",
  "thumbnail_text": "2 to 4 punchy words for the thumbnail",
  "scenes": [
    { "role": "${scenesPlan[0].role}", "narration": "~${scenesPlan[0].word_target} words", "visual_prompt": "Nova ... in ...", "on_screen_text": "max 6 words" }
  ],
  "cta": "call to action or cliffhanger"
}
Provide exactly ${scenesPlan.length} scenes in the same order and with the same roles (${scenesPlan.map((s) => s.role).join(", ")}).${fixes.length ? `\nFix these QA issues from the previous attempt:\n- ${fixes.join("\n- ")}` : ""}`;
  return { system, user, topic };
}

/** Nettoie et cale la sortie Gemini (ou un script fourni) sur le plan de scènes exact. */
export function sanitizeScript(raw, { brand = {}, trend = null, spec, scenesPlan } = {}) {
  const banned = String(brand.banned_words || brand.bannedWords || "")
    .split(/[,;\n]/)
    .map((w) => w.trim())
    .filter(Boolean);
  const lang = brand.language === "en" ? "en" : "fr";
  const profile = spec.profile;
  const title = cleanText(raw?.title || "", banned).slice(0, profile.titleMax) || brand.brand_name || brand.name || "AutoCM";
  const description =
    cleanText(raw?.description || "", banned).slice(0, profile.descriptionMax) || title;
  const rawTags = Array.isArray(raw?.tags) ? raw.tags : [];
  const tags = [...new Set(rawTags.map((t) => cleanText(String(t || ""), banned).replace(/^#/, "").slice(0, 30)).filter(Boolean))].slice(
    0,
    profile.tagsMax,
  );
  const rawScenes = Array.isArray(raw?.scenes) ? raw.scenes : [];
  const scenes = scenesPlan.map((plan, index) => {
    const source = rawScenes[index] || {};
    let narration = cleanText(source.narration || source.text || "", banned);
    if (!narration) narration = cleanText(raw?.hook || "", banned) || title;
    // Re-cale le nombre de mots autour de la cible (sans couper au milieu d'un mot).
    const words = narration.split(/\s+/).filter(Boolean);
    const target = plan.word_target;
    if (words.length > Math.ceil(target * 1.35)) narration = `${words.slice(0, Math.ceil(target * 1.2)).join(" ").replace(/[,;:]$/, "")}.`;
    const visualPrompt =
      cleanText(source.visual_prompt || source.visualPrompt || "", banned) ||
      novaScenePrompt({ environment: plan.environment, aspect: spec.aspect });
    const onScreen = cleanText(source.on_screen_text || source.onScreenText || "", banned)
      .replace(/[^\p{L}\p{N}\s'’!?-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 42);
    return {
      index,
      role: plan.role,
      start: plan.start,
      end: plan.end,
      duration: plan.duration,
      word_target: plan.word_target,
      narration,
      visual_prompt: visualPrompt,
      on_screen_text: onScreen || "",
      environment: plan.environment,
    };
  });
  const topic = cleanText(raw?.topic || trend?.title || brand.activity || title, banned).slice(0, 200);
  return {
    topic: topic || title,
    title,
    description,
    tags,
    hook: cleanText(raw?.hook || scenes[0]?.narration || "", banned) || scenes[0]?.narration || "",
    thumbnail_text: cleanText(raw?.thumbnail_text || raw?.thumbnailText || "", banned),
    cta: cleanText(raw?.cta || scenes[scenes.length - 1]?.narration || "", banned),
    language: lang,
    scenes,
    total_duration: spec.durationSeconds,
    target_duration: spec.durationSeconds,
    aspect: spec.aspect,
    platform: spec.platform,
    trend: trend ? { title: trend.title, source: trend.source || "", theme: trend.theme || "" } : null,
  };
}

/** Script de secours déterministe (dry-run sans clé, ou dernier recours). */
export function templateScript({ brand = {}, trend = null, spec, scenesPlan } = {}) {
  const lang = brand.language === "en" ? "en" : "fr";
  const filler = BAD_GEMINI[lang];
  const brandName = brand.brand_name || brand.name || "AutoCM";
  const activity = brand.activity || brandName;
  const topic = trend?.title || brand.topics || activity;
  const banned = String(brand.banned_words || brand.bannedWords || "")
    .split(/[,;\n]/)
    .map((w) => w.trim())
    .filter(Boolean);
  const seedText = {
    hook: lang === "en" ? `Here is what almost nobody tells you about ${topic}.` : `Voici ce que presque personne ne dit sur ${topic}.`,
    tension: lang === "en" ? `At first glance, ${activity} looks simple. Yet one detail changes everything.` : `Au premier regard, ${activity} semble simple. Pourtant un détail change tout.`,
    twist: lang === "en" ? `The twist: the real problem is not what you think. It is the method.` : `Le rebondissement : le vrai problème n'est pas celui que vous croyez. C'est la méthode.`,
    proof: lang === "en" ? `With ${brandName}, we apply one clear idea, step by step, without inventing anything.` : `Avec ${brandName}, on applique une idée claire, étape par étape, sans rien inventer.`,
    cta: lang === "en" ? `Follow ${brandName} to see the next part and the practical example.` : `Suivez ${brandName} pour voir la suite et l'exemple concret.`,
  };
  const rawScenes = scenesPlan.map((plan) => {
    const words = cleanText(seedText[plan.role] || seedText.proof, banned).split(/\s+/).filter(Boolean);
    let i = 0;
    while (words.length < Math.max(3, Math.round(plan.word_target * 0.85))) {
      words.push(filler[i % filler.length].split(/\s+/)[0]);
      i += 1;
    }
    const narration = words.slice(0, Math.max(3, Math.round(plan.word_target * 1.15))).join(" ");
    return {
      role: plan.role,
      narration,
      visual_prompt: novaScenePrompt({ environment: plan.environment, aspect: spec.aspect, extra: `sujet : ${activity}` }),
      on_screen_text: plan.role === "hook" ? (lang === "en" ? "The real reason" : "La vraie raison") : "",
    };
  });
  const title = cleanText(`${topic} : ${lang === "en" ? "the essential point" : "l'essentiel à savoir"}`, banned).slice(0, spec.profile.titleMax);
  return sanitizeScript(
    {
      topic,
      title,
      description:
        lang === "en"
          ? `${title}. A short video from ${brandName}.`
          : `${title}. Une vidéo courte de ${brandName}.`,
      tags: [activity, brandName, topic].map((t) => String(t).trim()).filter(Boolean),
      hook: cleanText(seedText.hook, banned),
      thumbnail_text: lang === "en" ? "The real reason" : "La vraie raison",
      scenes: rawScenes,
      cta: cleanText(seedText.cta, banned),
    },
    { brand, trend, spec, scenesPlan },
  );
}

/**
 * Agent 2 complet : recherche du plan, appel Gemini (JSON), validation, repli template en dry-run.
 */
export async function generateVideoScriptAgent({
  apiKey = "",
  brand = {},
  trend = null,
  durationSeconds = 60,
  platform = "youtube",
  aspect = "",
  fixes = [],
  fetchImpl = fetch,
  dryRun = false,
} = {}) {
  const spec = resolveVideoSpec({ platform, durationSeconds, aspect });
  const lang = brand.language === "en" ? "en" : "fr";
  const scenesPlan = allocateScenes(spec.durationSeconds, { language: lang });
  const warnings = [];
  if (spec.notice) warnings.push(spec.notice);

  const useTemplate = () => {
    warnings.push("script de secours déterministe utilisé (dry-run ou Gemini indisponible)");
    return templateScript({ brand, trend, spec, scenesPlan });
  };

  if (dryRun && !apiKey) {
    return { ok: true, script: useTemplate(), spec, warnings };
  }
  if (!apiKey) return { ok: false, script: null, spec, error: "clé Gemini manquante", warnings };

  const { system, user } = buildScriptPrompt({ brand, trend, spec, scenesPlan, fixes });
  const result = await geminiText({
    apiKey,
    system,
    prompt: user,
    maxTokens: 8192,
    json: true,
    temperature: 0.8,
    fetchImpl,
  });
  if (!result.ok) {
    if (dryRun) {
      warnings.push(`Gemini indisponible (${result.error})`);
      return { ok: true, script: useTemplate(), spec, warnings };
    }
    return { ok: false, script: null, spec, error: result.error, warnings };
  }
  const parsed = parseJsonLoose(result.text);
  if (!parsed || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
    if (dryRun) {
      warnings.push("réponse Gemini inexploitable");
      return { ok: true, script: useTemplate(), spec, warnings };
    }
    return { ok: false, script: null, spec, error: "réponse Gemini inexploitable (JSON scènes manquant)", warnings };
  }
  return { ok: true, script: sanitizeScript(parsed, { brand, trend, spec, scenesPlan }), spec, warnings };
}
