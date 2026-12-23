import test from "node:test";
import assert from "node:assert/strict";
import { normalizeImageCount, normalizeStyle } from "./platform-rules.mjs";
import {
  dimensionsForAspect,
  generateImageCaption,
  generateImagePost,
  planCarousel,
  validateCarousel,
} from "./imageposts.mjs";

const brand = { brand_name: "Nova Studio", activity: "conseils vidéo", language: "fr", tone: "amical" };

test("normalizeImageCount borne le nombre d'images entre 1 et 10", () => {
  assert.equal(normalizeImageCount(0), 1);
  assert.equal(normalizeImageCount(3), 3);
  assert.equal(normalizeImageCount(10), 10);
  assert.equal(normalizeImageCount(25), 10);
  assert.equal(normalizeImageCount("abc"), 1);
  assert.equal(normalizeStyle("inconnu"), "photorealiste");
  assert.equal(normalizeStyle("aquarelle"), "aquarelle");
});

test("planCarousel respecte le nombre demandé et le style", () => {
  for (const count of [1, 3, 5, 10]) {
    const plan = planCarousel({ count, style: "vibrant", topic: "montage", brand: "Nova Studio", aspect: "4:5" });
    assert.equal(plan.slides.length, count);
    assert.equal(plan.style, "vibrant");
    assert.ok(plan.slides.every((s) => s.prompt.includes("Nova")));
    assert.equal(plan.slides[0].role, count === 1 ? "cover" : "cover");
    if (count > 1) assert.equal(plan.slides[count - 1].role, "cta");
    assert.equal(new Set(plan.slides.map((s) => s.environment)).size, new Set(plan.slides.map((s) => s.index % 12)).size);
  }
});

test("dimensionsForAspect gère 4:5, 9:16, 1:1 et 16:9", () => {
  assert.deepEqual(dimensionsForAspect("4:5"), { width: 1080, height: 1350 });
  assert.deepEqual(dimensionsForAspect("9:16"), { width: 1080, height: 1920 });
  assert.deepEqual(dimensionsForAspect("1:1"), { width: 1080, height: 1080 });
  assert.deepEqual(dimensionsForAspect("16:9"), { width: 1920, height: 1080 });
});

test("generateImagePost génère N visuels (repli local PNG sans clé)", async () => {
  const result = await generateImagePost({ count: 3, style: "illustration", topic: "organisation", brand: "Nova Studio", apiKey: "", provider: "local" });
  assert.equal(result.count, 3);
  assert.equal(result.slides.length, 3);
  assert.ok(result.slides.every((s) => s.dataUrl.startsWith("data:image/png")));
  assert.equal(validateCarousel(result).ok, true);
});

test("generateImageCaption utilise Gemini puis retombe sur le gabarit", async () => {
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ caption: "Trois idées simples pour mieux organiser vos vidéos.", hashtags: ["organisation", "vidéo", "astuce"] }) }] } }],
    }),
    text: async () => "",
  });
  const result = await generateImageCaption({ apiKey: "k", brand, topic: "organisation", count: 3, fetchImpl });
  assert.match(result.caption, /Trois idées/);
  assert.deepEqual(result.hashtags, ["organisation", "vidéo", "astuce"]);

  const fallback = await generateImageCaption({ apiKey: "", brand, topic: "organisation", count: 2 });
  assert.match(fallback.caption, /2 images/);
  assert.ok(fallback.hashtags.length <= 3);
});
