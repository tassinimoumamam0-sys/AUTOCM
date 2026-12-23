import test from "node:test";
import assert from "node:assert/strict";
import { generateSceneVisuals, planVisualPrompts, visualSummary } from "./visual.mjs";
import { NOVA_CHARACTER_SHEET, renderNovaPng, renderNovaSvg } from "./nova.mjs";

const scenes = [
  { index: 0, role: "hook", narration: "a", visual_prompt: "", environment: "studio" },
  { index: 1, role: "twist", narration: "b", visual_prompt: "", environment: "parc" },
  { index: 2, role: "cta", narration: "c", visual_prompt: "", environment: "café" },
];

test("planVisualPrompts inclut le Character Sheet Nova et le format", () => {
  const plans = planVisualPrompts({ scenes, style: "cinematique", aspect: "9:16", brand: "Nova Studio" });
  assert.equal(plans.length, 3);
  for (const plan of plans) {
    assert.match(plan.prompt, /Nova/);
    assert.match(plan.prompt, /9:16/);
    assert.ok(plan.prompt.length > 60);
  }
  assert.match(NOVA_CHARACTER_SHEET, /Nova/);
  assert.match(NOVA_CHARACTER_SHEET, /blue/);
});

test("generateSceneVisuals utilise Gemini quand la clé et une réponse image existent", async () => {
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "aGVsbG8=" } }] } }],
    }),
    text: async () => "",
  });
  const result = await generateSceneVisuals({
    scenes,
    apiKey: "k",
    width: 180,
    height: 320,
    fetchImpl,
    provider: "gemini",
    allowPaidImages: true,
  });
  assert.equal(result.visuals.length, 3);
  assert.ok(result.visuals.every((v) => v.source === "gemini" && v.dataUrl.startsWith("data:image/png")));
  assert.equal(visualSummary(result.visuals).gemini, 3);
});

test("generateSceneVisuals reste dans le cloud : Gemini en quota passe à Pollinations", async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes("pollinations")) {
      return {
        ok: true,
        status: 200,
        headers: { get: () => "image/jpeg" },
        arrayBuffer: async () => new Uint8Array(6000).buffer,
        text: async () => "",
        json: async () => ({}),
      };
    }
    return { ok: false, status: 429, text: async () => "quota", json: async () => ({}) };
  };
  const result = await generateSceneVisuals({
    scenes,
    apiKey: "k",
    width: 144,
    height: 256,
    fetchImpl,
    provider: "gemini",
    allowPaidImages: true,
  });
  assert.equal(result.visuals.length, 3);
  assert.ok(result.visuals.every((v) => v.source === "pollinations" && v.dataUrl.startsWith("data:image/jpeg")));
  assert.equal(result.provider, "gemini");
});

test("aucun repli sur l'ordinateur : sans service cloud, la scène reste vide", async () => {
  const fetchImpl = async () => ({ ok: false, status: 503, text: async () => "down", json: async () => ({}) });
  const result = await generateSceneVisuals({ scenes, width: 144, height: 256, fetchImpl });
  assert.equal(result.visuals.length, 3);
  assert.ok(result.visuals.every((v) => v.dataUrl === ""));
  assert.ok(result.errors.length > 0);
  assert.equal(result.visuals.filter((v) => v.source === "local").length, 0);
});

test("le rendu local PNG est un vrai PNG et le SVG contient Nova", () => {
  const png = renderNovaPng({ width: 96, height: 128, variant: 2, environment: "parc" });
  const buffer = Buffer.from(png.dataUrl.split(",")[1], "base64");
  assert.deepEqual([...buffer.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(buffer.length > 500);
  const svg = renderNovaSvg({ width: 360, height: 640, caption: "Bonjour Nova" });
  assert.match(svg, /<svg/);
  assert.match(svg, /Bonjour Nova/);
  assert.match(svg, /#1d4ed8/);
});
