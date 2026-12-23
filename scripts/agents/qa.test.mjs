import test from "node:test";
import assert from "node:assert/strict";
import { checkTextPolicy, contentHash, runQa } from "./qa.mjs";
import { resolveVideoSpec } from "./platform-rules.mjs";
import { allocateScenes, templateScript } from "./scriptwriter.mjs";
import { generateSceneVisuals } from "./visual.mjs";
import { generateThumbnail } from "./thumbnail.mjs";
import { planVoiceover } from "./voiceover.mjs";
import { buildEditPlan } from "./editor.mjs";
import { buildSeoMetadata } from "./publisher.mjs";

const brand = {
  brand_name: "Nova Studio",
  activity: "conseils vidéo",
  language: "fr",
  tone: "amical",
  topics: "montage",
  banned_words: "arnaque",
};

async function fixture(duration = 30, aspect = "9:16") {
  const spec = resolveVideoSpec({ platform: "youtube", durationSeconds: duration, aspect });
  const script = templateScript({ brand, spec, scenesPlan: allocateScenes(spec.durationSeconds, { language: "fr" }) });
  const visuals = (await generateSceneVisuals({ scenes: script.scenes, aspect: spec.aspect, width: spec.width, height: spec.height, provider: "local" })).visuals;
  const thumbnail = generateThumbnail({ title: script.title, thumbnailText: script.thumbnail_text, aspect: spec.aspect });
  const voicePlan = planVoiceover({ scenes: script.scenes, language: "fr" });
  const editPlan = buildEditPlan({ scenes: script.scenes, spec });
  return { script, spec, visuals, thumbnail, voicePlan, editPlan, seo: buildSeoMetadata({ script, spec, brand }) };
}

test("runQa passe sur un paquet vidéo conforme", async () => {
  const data = await fixture(30);
  const qa = runQa({ kind: "video", ...data, brand });
  assert.equal(qa.verdict, "pass", qa.reasons.join(" ; "));
  assert.ok(qa.checks.every((c) => c.severity !== "block" || c.ok));
});

test("runQa bloque une durée hors cible", async () => {
  const data = await fixture(30);
  data.script.scenes[0].duration += 5;
  const qa = runQa({ kind: "video", ...data, brand });
  assert.equal(qa.verdict, "block");
  assert.ok(qa.checks.find((c) => c.id === "duration_exact" && !c.ok));
});

test("runQa bloque le contenu haineux / anti-strike", async () => {
  const data = await fixture(30);
  data.script.scenes[1].narration = "Il faut se suicider pour attirer des vues.";
  const qa = runQa({ kind: "video", ...data, brand });
  assert.equal(qa.verdict, "block");
  assert.ok(qa.checks.find((c) => c.id === "strike_rules" && !c.ok));
});

test("runQa bloque un contenu dupliqué", async () => {
  const data = await fixture(30);
  const hash = contentHash(`${data.script.title}\n${data.script.scenes.map((s) => s.narration).join(" ")}`);
  const qa = runQa({ kind: "video", ...data, brand, recentHashes: [hash] });
  assert.equal(qa.verdict, "block");
  assert.ok(qa.checks.find((c) => c.id === "duplicate" && !c.ok));
});

test("runQa demande une révision pour un prix inventé, un hashtag en trop ou une miniature illisible", async () => {
  const data = await fixture(30);
  data.script.description = `${data.script.description} Seulement 49 € aujourd'hui #a #b #c #d`;
  const qa = runQa({ kind: "video", ...data, brand });
  assert.equal(qa.verdict, "revise");
  assert.ok(qa.fixes.some((f) => /fait non sourcé/i.test(f)));
  assert.ok(qa.fixes.some((f) => /Hashtags/i.test(f)));

  const data2 = await fixture(30);
  data2.thumbnail = { ...data2.thumbnail, text: "UN DEUX TROIS QUATRE CINQ" };
  const qa2 = runQa({ kind: "video", ...data2, brand });
  assert.equal(qa2.verdict, "revise");
  assert.ok(qa2.checks.find((c) => c.id === "thumbnail" && !c.ok));
});

test("checkTextPolicy valide un post texte sain et bloque les cas à risque", () => {
  const ok = checkTextPolicy({
    text: "Trois astuces simples pour mieux organiser vos vidéos. #montage #astuce",
    platforms: ["youtube"],
    settings: brand,
  });
  assert.equal(ok.ok, true, ok.reasons.join("; "));

  const price = checkTextPolicy({ text: "Promo : 19 € seulement pour tout le monde !", platforms: ["youtube"], settings: brand });
  assert.equal(price.ok, false);

  const hate = checkTextPolicy({ text: "Message de harcèlement contre une personne.", platforms: ["youtube"], settings: brand });
  assert.equal(hate.verdict, "block");

  const hashtags = checkTextPolicy({ text: "Une astuce utile pour vos vidéos. #a #b #c #d", platforms: ["youtube"], settings: brand });
  assert.equal(hashtags.ok, false);

  const banned = checkTextPolicy({ text: "Cette astuce est une arnaque complète à éviter.", platforms: ["youtube"], settings: brand });
  assert.equal(banned.ok, false);
});
