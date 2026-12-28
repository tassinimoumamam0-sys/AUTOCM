process.env.VISUAL_RETRY_DELAY_MS = "0";
import test from "node:test";
import assert from "node:assert/strict";
import { generateImagePost, planCarousel, validateCarousel } from "./imageposts.mjs";

test("planCarousel respecte le nombre et les rôles", () => {
  const plan = planCarousel({ count: 4, style: "photorealiste", topic: "organisation", brand: "Nova" });
  assert.equal(plan.count, 4);
  assert.equal(plan.slides.length, 4);
  assert.equal(plan.slides[0].role, "cover");
  assert.equal(plan.slides[3].role, "cta");
  assert.ok(plan.slides.every((s) => /Nova/.test(s.prompt)));
});

test("generateImagePost génère N visuels via Pollinations", async () => {
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => "image/jpeg" },
    arrayBuffer: async () => new Uint8Array(6000).buffer,
    text: async () => "",
    json: async () => ({}),
  });
  const result = await generateImagePost({ count: 3, style: "illustration", topic: "organisation", brand: "Nova Studio", apiKey: "", fetchImpl });
  assert.equal(result.count, 3);
  assert.equal(result.slides.length, 3);
  assert.ok(result.slides.every((s) => s.dataUrl.startsWith("data:image/jpeg")));
  assert.equal(validateCarousel(result).ok, true);
});

test("validateCarousel détecte les images manquantes", () => {
  const broken = { count: 2, slides: [{ index: 0, dataUrl: "" }, { index: 1, dataUrl: "data:image/png;base64,AAAA" }] };
  const check = validateCarousel(broken);
  assert.equal(check.ok, false);
  assert.match(check.issues.join(" "), /absente/);
});
