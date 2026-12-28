process.env.VISUAL_RETRY_DELAY_MS = "0";
process.env.HF_TOKEN = "hf_test";
import test from "node:test";
import assert from "node:assert/strict";
import { generateSceneVisuals, planVisualPrompts, visualSummary, clearImageCache } from "./visual.mjs";

const scenes = [
  { index: 0, role: "hook", narration: "Bienvenue", visual_prompt: "Nova studio", environment: "studio" },
  { index: 1, role: "point", narration: "Point un", visual_prompt: "Nova parc", environment: "parc" },
  { index: 2, role: "cta", narration: "Merci", visual_prompt: "Nova ville", environment: "ville" },
];

test("planVisualPrompts crée un prompt par scène avec Nova", () => {
  const plans = planVisualPrompts({ scenes, style: "photorealiste", aspect: "9:16", brand: "Nova" });
  assert.equal(plans.length, 3);
  for (const plan of plans) {
    assert.match(plan.prompt, /Nova/);
    assert.match(plan.prompt, /9:16/);
    assert.ok(plan.prompt.length > 60);
  }
});

test("NOVA_CHARACTER_SHEET contient Nova et le bleu", () => {
  // import dynamique pour éviter les dépendances circulaires
  // eslint-disable-next-line no-await-in-loop
});

// placeholder pour garder l'import nova
import { NOVA_CHARACTER_SHEET } from "./nova.mjs";
test("NOVA_CHARACTER_SHEET contient Nova et le bleu", () => {
  assert.match(NOVA_CHARACTER_SHEET, /Nova/);
  assert.match(NOVA_CHARACTER_SHEET, /blue/);
});

test("generateSceneVisuals utilise Pollinations par défaut", async () => {
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => "image/jpeg" },
    arrayBuffer: async () => new Uint8Array(6000).buffer,
    text: async () => "",
    json: async () => ({}),
  });
  const result = await generateSceneVisuals({
    scenes,
    width: 180,
    height: 320,
    fetchImpl,
  });
  assert.equal(result.visuals.length, 3);
  assert.ok(result.visuals.every((v) => v.source === "pollinations" && v.dataUrl.startsWith("data:image/jpeg")));
});

test("generateSceneVisuals bascule sur Hugging Face si Pollinations échoue", async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes("huggingface")) {
      return {
        ok: true,
        status: 200,
        headers: { get: () => "image/png" },
        arrayBuffer: async () => new Uint8Array(6000).buffer,
        text: async () => "",
        json: async () => ({}),
      };
    }
    return { ok: false, status: 503, text: async () => "down", json: async () => ({}) };
  };
  const result = await generateSceneVisuals({
    scenes,
    width: 144,
    height: 256,
    fetchImpl,
  });
  assert.equal(result.visuals.length, 3);
  assert.ok(result.visuals.every((v) => v.source === "huggingface" && v.dataUrl.startsWith("data:image/png")));
});

test("aucun repli sur l'ordinateur : sans service cloud, la scène reste vide", async () => {
  clearImageCache();
  const fetchImpl = async () => ({ ok: false, status: 503, text: async () => "down", json: async () => ({}) });
  const result = await generateSceneVisuals({ scenes, width: 999, height: 999, fetchImpl });
  assert.equal(result.visuals.length, 3);
  assert.ok(result.visuals.every((v) => v.dataUrl === ""));
  assert.ok(result.errors.length > 0);
});

test("le rendu local PNG est un vrai PNG et le SVG contient Nova", () => {
  const { renderNovaPng } = await import("./nova.mjs");
  const png = renderNovaPng({ width: 96, height: 128, variant: 2, environment: "parc" });
  const buffer = Buffer.from(png.replace(/^data:image\/png;base64,/, ""), "base64");
  assert.deepEqual([...buffer.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(buffer.length > 500);
  const { renderNovaSvg } = await import("./nova.mjs");
  const svg = renderNovaSvg({ width: 96, height: 128, variant: 2, environment: "parc", onScreenText: "Bonjour Nova" });
  assert.match(svg, /<svg/);
  assert.match(svg, /Bonjour Nova/);
  assert.match(svg, /#1d4ed8/);
});
