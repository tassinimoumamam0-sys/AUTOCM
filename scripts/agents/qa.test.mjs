process.env.VISUAL_RETRY_DELAY_MS = "0";
import test from "node:test";
import assert from "node:assert/strict";
import { generateSceneVisuals } from "./visual.mjs";
import { runQa, checkTextPolicy } from "./qa.mjs";

const script = {
  title: "Organiser son temps en 3 étapes",
  description: "Une méthode simple pour mieux gérer son emploi du temps.",
  scenes: [
    { narration: "Bienvenue dans cette vidéo sur l'organisation du temps de travail au quotidien.", duration: 3, start: 0, end: 3 },
    { narration: "Première étape : lister toutes les tâches de la semaine sur une feuille.", duration: 3, start: 3, end: 6 },
    { narration: "Deuxième étape : prioriser selon l'urgence et l'importance réelle.", duration: 3, start: 6, end: 9 },
  ],
};
const spec = { durationSeconds: 9, profile: { hashtagsMax: 3, titleMax: 100, descriptionMax: 4900, tagsMax: 10 } };
const brand = { brand_name: "Nova", banned_words: "" };

test("runQa passe sur un script propre", async () => {
  const visuals = (await generateSceneVisuals({ scenes: script.scenes, aspect: spec.aspect, width: spec.width, height: spec.height, fetchImpl: async () => ({ ok: true, status: 200, headers: { get: () => "image/jpeg" }, arrayBuffer: async () => new Uint8Array(6000).buffer, text: async () => "", json: async () => ({}) }) })).visuals;
  const result = runQa({ kind: "video", script, spec, visuals, voicePlan: { engine: "edge-tts", scenes: script.scenes.map((s, i) => ({ index: i, text: s.narration, words: 10, targetDuration: 3, expectedDuration: 3, ratePct: 0 })) }, brand });
  assert.equal(result.verdict, "pass");
});

test("checkTextPolicy bloque un texte avec claim", () => {
  const result = checkTextPolicy({ text: "Notre produit est le meilleur du marché à 50% de réduction", platforms: ["youtube"], settings: { brand_name: "Nova", banned_words: "" } });
  assert.equal(result.ok, false);
});
