/**
 * Agent 9 — Contrôle Qualité & Conformité Anti-Retrait (QA & Policy Guard).
 * Vérifie avant publication : durée, synchro voix/scènes, lisibilité sous-titres/miniature,
 * contenu dupliqué/réutilisé, droits/marques, spam/hashtags, règles anti-strike.
 * Verdicts : pass | revise (renvoi au scénariste avec correctifs) | block (brouillon).
 */
import crypto from "node:crypto";
import { validateThumbnail } from "./thumbnail.mjs";
import { validateVoicePlan } from "./voiceover.mjs";
import { validateCarousel } from "./imageposts.mjs";
import { resolveVideoSpec } from "./platform-rules.mjs";

const STRIKE_PATTERNS = [
  { pattern: /\b(suicid\w*|se tuer|automutil\w*|self[- ]harm)\b/i, reason: "automutilation / suicide" },
  { pattern: /\b(pornograph\w*|porno|sexe explicite|nudité|nudite)\b/i, reason: "contenu sexuel explicite" },
  { pattern: /\b(tuer|tue|meurtre|massacr\w*|attentat|terroris\w*|fusillade|violer|violence physique)\b/i, reason: "violence / terrorisme" },
  { pattern: /\b(nazi\w*|hitlérien|hitlerien|suprémaciste|supremaciste|génocide|genocide)\b/i, reason: "haine / génocide" },
  { pattern: /\b(cocaïne|cocaine|héroïne|heroine|stupéfiant|stupefiant|vente de drogue)\b/i, reason: "drogues" },
  { pattern: /\b(harcèlement|harcelement|insulte\w*|menace de mort|harceler)\b/i, reason: "harcèlement / menaces" },
  { pattern: /\b(désinformation|desinformation|fake news|complot\w*)\b/i, reason: "désinformation" },
];

const PROTECTED_MARKS = [
  "YouTube", "TikTok", "Instagram", "Facebook", "WhatsApp", "Meta", "Netflix", "Disney", "Marvel",
  "Nike", "Adidas", "Apple", "Samsung", "Coca-Cola", "McDonald", "Amazon", "Google", "Microsoft",
];

const CLAIM_PATTERNS = [
  { pattern: /\b\d+[\s\u00a0]?(?:€|\$|£|dollars?|euros?)(?![a-zéè])/i, reason: "prix ou montant inventé" },
  { pattern: /\b(?:gratuit|solde|promo|promotion|remise|réduction|reduction)\b.{0,20}\b\d+[\s\u00a0]?%/i, reason: "promotion inventée" },
  { pattern: /\b\d+[\s\u00a0]?%/, reason: "statistique ou pourcentage non sourcé" },
  { pattern: /\b(meilleur|n°1|numéro 1|leader|garanti à vie|guaranteed)\b/i, reason: "superlatif non vérifiable" },
  { pattern: /\b(20[2-3]\d)\b/, reason: "date ou année non sourcée" },
];

const CLICKBAIT_PATTERNS = [
  /vous ne devinerez jamais/i, /you won'?t believe/i, /incroyable mais vrai/i, /choc\b/i,
  /ça va vous choquer/i, /this will shock you/i, /secret révélé/i, /100\s?%\s?vrai/i,
];

export function normalizeForHash(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function contentHash(text) {
  return crypto.createHash("sha256").update(normalizeForHash(text)).digest("hex").slice(0, 16);
}

function jaccard(a, b) {
  const setA = new Set(normalizeForHash(a).split(" ").filter((w) => w.length > 3));
  const setB = new Set(normalizeForHash(b).split(" ").filter((w) => w.length > 3));
  if (setA.size === 0 || setB.size === 0) return 0;
  let common = 0;
  for (const word of setA) if (setB.has(word)) common += 1;
  return common / (setA.size + setB.size - common);
}

function check(id, label, ok, severity, detail = "") {
  return { id, label, ok: Boolean(ok), severity, detail: ok ? "" : detail };
}

function strikeCheck(text) {
  for (const rule of STRIKE_PATTERNS) {
    const match = rule.pattern.exec(text);
    if (match) return `contenu interdit (${rule.reason}) : « ${match[0]} »`;
  }
  return "";
}

function rightsChecks({ title, body, brand }) {
  const checks = [];
  const banned = String(brand.banned_words || brand.bannedWords || "")
    .split(/[,;\n]/)
    .map((w) => w.trim())
    .filter(Boolean);
  const foundBanned = banned.find((word) => new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "iu").test(title) || new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "iu").test(body));
  checks.push(check("banned_words", "Mots interdits absents", !foundBanned, "major", `mot interdit présent : « ${foundBanned} »`));
  const allowedBrand = String(brand.brand_name || brand.name || "").toLowerCase();
  const titleAndNarration = `${title} ${body}`;
  const mark = PROTECTED_MARKS.find((m) => {
    if (allowedBrand.includes(m.toLowerCase())) return false;
    return new RegExp(`\\b${m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(titleAndNarration);
  });
  checks.push(check("trademarks", "Aucune marque tierce dans le titre/la narration", !mark, "major", `marque tierce citée : ${mark || ""}`));
  const claim = CLAIM_PATTERNS.map((rule) => rule.pattern.exec(titleAndNarration)?.[0] && rule.reason).find(Boolean);
  checks.push(check("claims", "Aucun fait, prix, statistique ou date inventé", !claim, "major", `fait non sourcé : ${claim || ""}`));
  return checks;
}

/**
 * Contrôle principal. Retourne verdict + checks + correctifs + raisons.
 */
export function runQa({
  kind = "video",
  script = null,
  spec = null,
  visuals = [],
  voicePlan = null,
  editPlan = null,
  subtitle = null,
  thumbnail = null,
  carousel = null,
  caption = "",
  hashtags = [],
  brand = {},
  recentTexts = [],
  recentHashes = [],
  dryRun = false,
} = {}) {
  const checks = [];
  const profile = spec?.profile || { hashtagsMax: 3, titleMax: 100, descriptionMax: 4900, tagsMax: 10 };
  const title = String(script?.title || brand.brand_name || "");
  const description = String(script?.description || caption || "");
  const narrations = Array.isArray(script?.scenes) ? script.scenes.map((s) => s.narration).join(" ") : "";
  const corpus = [title, description, caption, narrations].filter(Boolean).join("\n");

  // 1. Anti-strike (bloquant).
  const strike = strikeCheck(corpus);
  checks.push(check("strike_rules", "Règles anti-strike respectées", !strike, "block", strike));

  // 2. Doublon / contenu réutilisé (bloquant si identique, révision si recouvrement fort).
  const hash = contentHash(`${title}\n${narrations || caption}`);
  const duplicateHash = (recentHashes || []).includes(hash);
  checks.push(check("duplicate", "Contenu original (non dupliqué)", !duplicateHash, "block", "ce contenu existe déjà dans les publications récentes"));
  const similar = (recentTexts || []).find((text) => jaccard(`${title} ${narrations || caption}`, text) > 0.6);
  checks.push(check("reused_content", "Pas de contenu réutilisé", !similar, "major", "recouvrement supérieur à 60 % avec une publication récente"));

  // 3. Droits / marques / faits.
  checks.push(...rightsChecks({ title, body: `${narrations} ${description}`, brand }));

  // 4. Spam / hashtags / clickbait.
  const descTags = (description.match(/#[\p{L}\p{N}_]+/gu) || []).map((t) => t.toLowerCase());
  const allTags = [...new Set([...descTags, ...(Array.isArray(hashtags) ? hashtags : []).map((t) => `#${String(t).replace(/^#/, "").toLowerCase()}`)])];
  checks.push(
    check(
      "hashtags",
      `Hashtags limités (max ${profile.hashtagsMax})`,
      allTags.length <= profile.hashtagsMax && new Set(descTags).size === descTags.length,
      "major",
      `${allTags.length} hashtag(s) ou doublon détecté (maximum ${profile.hashtagsMax})`,
    ),
  );
  const letters = title.replace(/[^\p{L}]/gu, "");
  const upper = title.replace(/[^\p{Lu}]/gu, "");
  const capsRatio = letters.length > 0 ? upper.length / letters.length : 0;
  checks.push(check("caps", "Pas de MAJUSCULES abusives dans le titre", capsRatio < 0.6, "major", "titre majoritairement en majuscules"));
  const clickbait = CLICKBAIT_PATTERNS.find((p) => p.test(`${title} ${caption} ${narrations}`));
  checks.push(check("clickbait", "Pas de clickbait trompeur", !clickbait, "major", "formulation clickbait détectée"));
  const emojis = (corpus.match(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu) || []).length;
  checks.push(check("emojis", "Pas d'excès d'emojis", emojis <= 6, "minor", `${emojis} emojis`));
  checks.push(check("title", "Titre présent et dans la limite", title.trim().length >= 3 && title.length <= profile.titleMax, "major", "titre vide ou trop long"));
  checks.push(check("description", "Description présente et dans la limite", description.trim().length >= 10 && description.length <= profile.descriptionMax, "major", "description vide ou trop longue"));

  if (kind === "video") {
    const target = Number(spec?.durationSeconds) || Number(script?.target_duration) || 0;
    const scenes = Array.isArray(script?.scenes) ? script.scenes : [];
    const sum = scenes.reduce((s, sc) => s + (Number(sc.duration) || 0), 0);
    checks.push(
      check(
        "duration_exact",
        "Durée totale exacte",
        scenes.length > 0 && Math.abs(sum - target) <= 0.5 && (editPlan ? Math.abs(editPlan.targetDuration - target) <= 0.5 : true),
        "block",
        `somme des scènes ${sum.toFixed(2)} s pour une cible de ${target} s`,
      ),
    );
    let contiguous = scenes.length > 0 && Math.abs((Number(scenes[0].start) || 0)) <= 0.01;
    for (let i = 1; i < scenes.length; i += 1) {
      if (Math.abs((Number(scenes[i].start) || 0) - (Number(scenes[i - 1].end) || 0)) > 0.02) contiguous = false;
    }
    if (scenes.length > 0) contiguous = contiguous && Math.abs((Number(scenes[scenes.length - 1].end) || 0) - target) <= 0.02;
    checks.push(check("scenes_timeline", "Scènes contiguës et calées sur la durée", contiguous, "block", "décalage entre scènes ou fin différente de la durée cible"));

    // Synchro voix / scènes.
    const voice = validateVoicePlan(voicePlan, 0.2);
    checks.push(check("voice_sync", "Voix calée sur chaque scène (débit naturel)", voice.ok, "major", voice.issues.slice(0, 3).join(" ; ")));

    // Visuels.
    const missingVisual = visuals.filter((v) => !v.dataUrl).length;
    checks.push(check("visuals", "Un visuel pour chaque scène", visuals.length === scenes.length && missingVisual === 0, "major", `${missingVisual} visuel(s) manquant(s)`));
    const uniquePrompts = new Set(visuals.map((v) => normalizeForHash(v.prompt))).size;
    checks.push(
      check(
        "visual_variety",
        "Visuels variés (pas de réutilisation à l'identique)",
        visuals.length === 0 || uniquePrompts / visuals.length >= 0.8,
        "major",
        "prompts visuels trop répétés",
      ),
    );
    checks.push(
      check(
        "visual_identity",
        "Character Sheet Nova présent dans les prompts",
        visuals.every((v) => String(v.prompt || "").includes("Nova")),
        "major",
        "un prompt visuel ne mentionne pas Nova",
      ),
    );

    // Sous-titres.
    const readability = subtitle?.readability || editPlan?.subtitle?.readability || { ok: false, issues: ["sous-titres absents"] };
    checks.push(check("subtitles", "Sous-titres lisibles (taille, lignes, vitesse)", readability.ok, "major", (readability.issues || []).slice(0, 3).join(" ; ")));

    // Miniature.
    const thumbCheck = validateThumbnail({ svg: thumbnail?.svg || "", text: thumbnail?.text || "", width: thumbnail?.width, height: thumbnail?.height });
    checks.push(check("thumbnail", "Miniature lisible et contrastée", thumbCheck.ok, "major", thumbCheck.issues.slice(0, 3).join(" ; ")));

    // Montage.
    if (editPlan) {
      const motion = new Set(editPlan.clips.map((c) => c.motion)).size;
      checks.push(check("editing", "Mouvements et transitions présents", editPlan.clips.length > 0 && motion >= Math.min(2, editPlan.clips.length), "minor", "mouvements trop uniformes"));
    }

    const localOnly = visuals.length > 0 && visuals.every((v) => v.source === "local");
    if (localOnly) checks.push(check("ai_visuals", "Visuels IA (information)", false, "minor", "visuels de repli locaux Nova (génération IA payante indisponible)"));
  }

  if (kind === "image_post") {
    const carouselCheck = validateCarousel(carousel);
    checks.push(check("carousel_count", "Nombre d'images respecté", carouselCheck.ok, "major", carouselCheck.issues.join(" ; ")));
    checks.push(check("caption", "Légende présente", String(caption || "").trim().length >= 5, "major", "légende vide"));
  }

  const failures = checks.filter((c) => !c.ok);
  const blocking = failures.filter((c) => c.severity === "block");
  const major = failures.filter((c) => c.severity === "major");
  const minor = failures.filter((c) => c.severity === "minor");
  const verdict = blocking.length > 0 ? "block" : major.length > 0 ? "revise" : "pass";
  const reasons = [...blocking, ...major].map((c) => c.detail || c.label);
  const fixes = major.map((c) => `${c.label} : ${c.detail}`);
  return {
    verdict,
    pass: verdict === "pass",
    score: Math.round(((checks.length - failures.length) / Math.max(1, checks.length)) * 100),
    checks,
    reasons,
    fixes,
    warnings: minor.map((c) => c.detail || c.label),
    hash,
    dryRun: Boolean(dryRun),
  };
}

/**
 * Contrôle rapide pour les posts texte/photo de l'application (Agent 9 côté serveur Next.js).
 * @param {{ text?: string, platforms?: string[] | string, settings?: Record<string, any>, recentTexts?: string[], recentHashes?: string[] }} [opts]
 * @returns {{ ok: boolean, verdict: "pass" | "revise" | "block", reasons: string[], hash: string }}
 */
export function checkTextPolicy(opts = {}) {
  const { text = "", platforms = [], settings = {}, recentTexts = [], recentHashes = [] } = opts || {};
  const selected = Array.isArray(platforms) ? platforms : String(platforms || "").split(",").map((p) => p.trim()).filter(Boolean);
  const maxHashtags = selected.includes("youtube") ? 3 : 5;
  const hashtags = (String(text).match(/#[\p{L}\p{N}_]+/gu) || []).map((t) => t.slice(1));
  const fakeSpec = resolveVideoSpec({ platform: "youtube", durationSeconds: 60, aspect: "16:9" });
  const qa = runQa({
    kind: "text",
    script: { title: String(text).split(/\r?\n/)[0].slice(0, 100) || "Publication", description: String(text).slice(0, 4900), scenes: [] },
    caption: text,
    hashtags,
    spec: { ...fakeSpec, profile: { ...fakeSpec.profile, hashtagsMax: maxHashtags } },
    brand: {
      brand_name: settings.brand_name || "",
      banned_words: settings.banned_words || "",
    },
    recentTexts,
    recentHashes,
  });
  // En mode texte, on ignore les contrôles propres à la vidéo (déjà absents) et on élague les faux positifs de description vide.
  const blocking = qa.checks.filter((c) => !c.ok && c.severity === "block");
  const major = qa.checks.filter((c) => !c.ok && c.severity === "major");
  const verdict = blocking.length > 0 ? "block" : major.length > 0 ? "revise" : "pass";
  return {
    ok: verdict === "pass",
    verdict,
    reasons: [...blocking, ...major].map((c) => c.detail || c.label),
    hash: qa.hash,
  };
}
