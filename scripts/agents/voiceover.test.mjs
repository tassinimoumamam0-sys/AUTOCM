import test from "node:test";
import assert from "node:assert/strict";
import { planVoiceover, selectVoice, validateVoicePlan, WORDS_PER_SECOND } from "./voiceover.mjs";

test("selectVoice choisit une voix neuronale française ou anglaise", () => {
  assert.equal(selectVoice({ language: "fr", preferred: "" }), "fr-FR-DeniseNeural");
  assert.equal(selectVoice({ language: "fr", preferred: "fr-FR-HenriNeural" }), "fr-FR-HenriNeural");
  assert.equal(selectVoice({ language: "en" }), "en-US-AriaNeural");
  // Voix inconnue ou robotique refusée : retour à la voix neuronale par défaut.
  assert.equal(selectVoice({ language: "fr", preferred: "espeak" }), "fr-FR-DeniseNeural");
});

test("planVoiceover ajuste le débit pour tenir la durée de chaque scène", () => {
  const scenes = [
    { index: 0, start: 0, end: 3, duration: 3, narration: "Voici le secret que personne ne vous dit jamais." },
    { index: 1, start: 3, end: 9, duration: 6, narration: "Une méthode simple, concrète et facile à appliquer dès aujourd'hui dans vos vidéos." },
  ];
  const plan = planVoiceover({ scenes, language: "fr" });
  assert.equal(plan.engine, "edge-tts");
  assert.equal(plan.voice, "fr-FR-DeniseNeural");
  assert.equal(plan.allowRoboticFallback, false);
  assert.equal(plan.scenes.length, 2);
  for (const scene of plan.scenes) {
    assert.match(scene.rate, /^[+-]\d+%$/);
    const ratio = Math.abs(scene.expectedDuration - scene.targetDuration) / scene.targetDuration;
    assert.ok(ratio < 0.2, `scène ${scene.index} : écart ${ratio}`);
  }
  const check = validateVoicePlan(plan);
  assert.equal(check.ok, true, check.issues.join("; "));
});

test("planVoiceover laisse le débit dans une plage naturelle et signale les scènes vides", () => {
  const plan = planVoiceover({
    scenes: [{ index: 0, duration: 3, narration: "" }],
    language: "en",
  });
  assert.equal(plan.voice, "en-US-AriaNeural");
  const check = validateVoicePlan(plan, 0.2);
  assert.equal(check.ok, false);
  assert.ok(check.issues.some((issue) => /vide/.test(issue)));
  assert.equal(WORDS_PER_SECOND.fr > 2 && WORDS_PER_SECOND.en > 2, true);
});
