import test from "node:test";
import assert from "node:assert/strict";
import {
  allocateScenes,
  generateVideoScriptAgent,
  templateScript,
  wordBudget,
} from "./scriptwriter.mjs";
import { resolveVideoSpec } from "./platform-rules.mjs";

const brand = {
  brand_name: "Nova Studio",
  activity: "conseils vidéo",
  description: "Studio de formation vidéo.",
  audience: "créateurs",
  tone: "amical",
  language: "fr",
  topics: "montage, rétention",
  banned_words: "arnaque",
  goal: "notoriete",
};

for (const duration of [15, 30, 60, 90, 300]) {
  test(`allocateScenes respecte la durée exacte de ${duration} s`, () => {
    const scenes = allocateScenes(duration, { language: "fr" });
    assert.ok(scenes.length >= 3 && scenes.length <= 12);
    const sum = scenes.reduce((s, sc) => s + sc.duration, 0);
    assert.ok(Math.abs(sum - duration) < 0.05, `somme ${sum}`);
    assert.equal(scenes[0].start, 0);
    assert.equal(scenes[scenes.length - 1].end, duration);
    for (let i = 1; i < scenes.length; i += 1) {
      assert.ok(Math.abs(scenes[i].start - scenes[i - 1].end) < 0.01);
    }
    assert.equal(scenes[0].role, "hook");
    assert.equal(scenes[scenes.length - 1].role, "cta");
    if (duration >= 15) assert.ok(scenes[0].duration <= 3.01, "hook limité à 3 s");
    for (const scene of scenes) assert.ok(scene.word_target >= 3);
  });
}

test("wordBudget suit le débit de parole", () => {
  assert.equal(wordBudget(60, "fr"), Math.round(60 * 2.35));
  assert.ok(wordBudget(60, "en") > 0);
});

test("resolveVideoSpec borne la durée selon la plateforme et signale le dépassement", () => {
  const ok = resolveVideoSpec({ platform: "youtube", durationSeconds: 90, aspect: "9:16" });
  assert.equal(ok.durationSeconds, 90);
  assert.equal(ok.width, 1080);
  assert.equal(ok.height, 1920);
  assert.equal(ok.clamped, false);
  const verticalLong = resolveVideoSpec({ platform: "youtube", durationSeconds: 300, aspect: "9:16" });
  assert.equal(verticalLong.durationSeconds, 300);
  const huge = resolveVideoSpec({ platform: "tiktok", durationSeconds: 900 });
  assert.equal(huge.clamped, true);
  assert.equal(huge.durationSeconds, 600);
  assert.match(huge.notice, /ramenée/);
});

test("templateScript produit un script valide, sans mot interdit", async () => {
  const result = await generateVideoScriptAgent({
    brand,
    durationSeconds: 30,
    platform: "youtube",
    aspect: "9:16",
    dryRun: true,
    apiKey: "",
  });
  assert.equal(result.ok, true);
  assert.equal(result.script.target_duration, 30);
  assert.ok(result.script.scenes.length >= 3);
  assert.ok(result.script.scenes.every((s) => s.narration && s.visual_prompt.includes("Nova")));
  assert.ok(!JSON.stringify(result.script).toLowerCase().includes("arnaque"));
  for (const scene of result.script.scenes) {
    assert.ok(scene.duration > 0);
    assert.ok(scene.end > scene.start);
  }
});

test("generateVideoScriptAgent appelle Gemini en JSON et cale les scènes sur le plan", async () => {
  const payload = {
    topic: "Retention",
    title: "3 astuces de montage pour retenir l'attention",
    description: "Des astuces simples pour garder l'attention. #montage #rétention",
    tags: ["montage", "rétention", "vidéo", "astuce"],
    hook: "Regardez pourquoi votre vidéo perd des spectateurs.",
    thumbnail_text: "La vraie raison",
    scenes: [1, 2, 3, 4].map((i) => ({
      narration: `Scène ${i} : une astuce claire et concrète pour garder l'attention du spectateur jusqu'au bout sans l'ennuyer.`,
      visual_prompt: `Nova, veste bleue, dans un studio lumineux, scène ${i}`,
      on_screen_text: `Astuce ${i}`,
    })),
    cta: "Suivez pour la suite.",
  };
  let captured = "";
  const fetchImpl = async (_url, options) => {
    captured = options.body;
    return {
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }),
      text: async () => "",
    };
  };
  const result = await generateVideoScriptAgent({
    apiKey: "test-key",
    brand,
    durationSeconds: 30,
    platform: "youtube",
    aspect: "9:16",
    fixes: ["Hashtags limités"],
    fetchImpl,
    dryRun: false,
  });
  assert.equal(result.ok, true);
  assert.equal(result.script.scenes.length, 4);
  assert.equal(result.script.total_duration, 30);
  assert.match(captured, /Fix these QA issues/);
  assert.match(captured, /Hashtags limités/);
  assert.ok(result.script.scenes[0].duration > 0);
});

test("generateVideoScriptAgent échoue proprement sans clé et hors dry-run", async () => {
  const result = await generateVideoScriptAgent({ brand, durationSeconds: 15, apiKey: "", dryRun: false });
  assert.equal(result.ok, false);
  assert.match(result.error, /clé Gemini/);
});

test("templateScript nettoie les mots interdits", () => {
  const spec = resolveVideoSpec({ platform: "youtube", durationSeconds: 15 });
  const scenes = allocateScenes(15, { language: "fr" });
  const script = templateScript({ brand: { ...brand, topics: "arnaque" }, spec, scenesPlan: scenes });
  assert.ok(!script.title.toLowerCase().includes("arnaque"));
});
