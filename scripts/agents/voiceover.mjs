/**
 * Agent 6 — Voix-Off Naturelle.
 * Voix neuronales expressives uniquement (edge-tts, repli Piper si configuré).
 * Les voix robotiques (espeak-ng) sont désactivées par défaut.
 */
export const WORDS_PER_SECOND = { fr: 2.35, en: 2.55 };

export const NEURAL_VOICES = {
  fr: [
    { id: "fr-FR-DeniseNeural", label: "Denise (femme, chaleureuse)" },
    { id: "fr-FR-HenriNeural", label: "Henri (homme, posé)" },
    { id: "fr-FR-EloiseNeural", label: "Éloïse (femme, jeune)" },
  ],
  en: [
    { id: "en-US-AriaNeural", label: "Aria (female, warm)" },
    { id: "en-US-GuyNeural", label: "Guy (male, calm)" },
    { id: "en-US-JennyNeural", label: "Jenny (female, friendly)" },
  ],
};

export function countWords(text) {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

/** Nettoie le texte pour la synthèse : pas de markdown, d'emoji, d'URL ni de balises. */
export function cleanNarration(text) {
  return String(text || "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/[*_#`>~]/g, "")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function selectVoice({ language = "fr", preferred = "" } = {}) {
  const lang = language === "en" ? "en" : "fr";
  const forced = String(preferred || process.env.TTS_VOICE || "").trim();
  const voices = NEURAL_VOICES[lang];
  if (forced && voices.some((v) => v.id === forced)) return forced;
  return voices[0].id;
}

/**
 * Planifie la voix off pour que chaque scène tienne dans sa durée cible.
 * Le débit (rate) est ajusté par scène dans une plage naturelle (-30 % à +40 %).
 */
export function planVoiceover({
  scenes = [],
  language = "fr",
  voice = "",
  baseRatePct = 0,
  allowRoboticFallback = false,
} = {}) {
  const lang = language === "en" ? "en" : "fr";
  const chosenVoice = voice || selectVoice({ language: lang });
  const baseRate = WORDS_PER_SECOND[lang];
  const planned = [];
  let totalExpected = 0;

  scenes.forEach((scene, index) => {
    const text = cleanNarration(scene?.narration || scene?.text || "");
    const words = countWords(text);
    const targetDuration = Math.max(0.5, Number(scene?.duration) || 2);
    const naturalDuration = words > 0 ? words / baseRate : targetDuration;
    const neededPct = ((naturalDuration / targetDuration - 1) * 100);
    const ratePct = Math.round(Math.max(-35, Math.min(45, baseRatePct + neededPct)));
    const effectiveRate = baseRate * (1 + ratePct / 100);
    const expectedDuration = words > 0 ? words / effectiveRate : targetDuration;
    totalExpected += expectedDuration;
    planned.push({
      index,
      text,
      words,
      start: Number(scene?.start) || 0,
      end: Number(scene?.end) || targetDuration,
      targetDuration,
      rate: `${ratePct >= 0 ? "+" : ""}${ratePct}%`,
      ratePct,
      expectedDuration: Number(expectedDuration.toFixed(2)),
      voice: chosenVoice,
    });
  });

  return {
    engine: "edge-tts",
    voice: chosenVoice,
    language: lang,
    baseRatePct,
    allowRoboticFallback: allowRoboticFallback === true || process.env.TTS_ALLOW_FALLBACK === "espeak",
    fallbackEngine: process.env.TTS_FALLBACK === "piper" ? "piper" : "",
    scenes: planned,
    totalExpected: Number(totalExpected.toFixed(2)),
  };
}

/** Contrôle qualité de la voix : pas de scène vide, débit dans la plage, moteur neuronal. */
export function validateVoicePlan(plan, toleranceRatio = 0.35) {
  const issues = [];
  if (!plan || !Array.isArray(plan.scenes) || plan.scenes.length === 0) {
    return { ok: false, issues: ["plan de voix vide"] };
  }
  if (plan.engine !== "edge-tts" && plan.engine !== "piper") {
    issues.push(`moteur vocal non neuronal : ${plan.engine}`);
  }
  for (const scene of plan.scenes) {
    if (!scene.text || scene.words < 2) issues.push(`scène ${scene.index + 1} : texte vide ou trop court`);
    if (scene.ratePct < -35 || scene.ratePct > 45) {
      issues.push(`scène ${scene.index + 1} : débit ${scene.rate} hors plage naturelle`);
    }
    const ratio = scene.targetDuration > 0 ? Math.abs(scene.expectedDuration - scene.targetDuration) / scene.targetDuration : 1;
    if (ratio > toleranceRatio) {
      issues.push(
        `scène ${scene.index + 1} : durée estimée ${scene.expectedDuration.toFixed(1)} s pour une cible de ${scene.targetDuration.toFixed(1)} s`,
      );
    }
  }
  return { ok: issues.length === 0, issues };
}
