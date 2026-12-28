process.env.VISUAL_RETRY_DELAY_MS = "0";
process.env.IMAGE_PROVIDER = "pollinations";

const pollImage = async () => ({
  ok: true,
  status: 200,
  headers: { get: () => "image/jpeg" },
  arrayBuffer: async () => new Uint8Array(6000).buffer,
  text: async () => "",
  json: async () => ({}),
});
const withImages = (fn) => async (url, options) =>
  String(url).includes("pollinations") ? pollImage() : fn(url, options);

import test from "node:test";
import assert from "node:assert/strict";
import { runVideoPipeline } from "./orchestrator.mjs";

const baseBrand = {
  brand_name: "Nova",
  activity: "organisation",
  description: "Aide à l'organisation",
  audience: "pros",
  topics: "organisation,temps",
  banned_words: "",
  tone: "professionnel",
  goal: "engagement",
  language: "fr",
  post_length: "court",
  emojis: true,
  hashtags: true,
  mix_educational: 40,
  mix_entertaining: 20,
  mix_promotional: 20,
  mix_behind: 20,
  dryRun: true,
};

const fakeFetch = async (url) => {
  if (String(url).includes("rss") || String(url).includes("news.google")) {
    return { ok: true, status: 200, text: async () => "<rss><channel><item><title>Sujet</title><link>http://x</link></item></channel></rss>", json: async () => ({}) };
  }
  return { ok: false, status: 404, text: async () => "", json: async () => ({}) };
};

test("dry-run complet sans clé : pipeline vidéo 9 agents, aucune publication", async () => {
  const result = await runVideoPipeline({
    brand: baseBrand,
    platform: "youtube",
    durationSeconds: 30,
    aspect: "9:16",
    style: "photorealiste",
    apiKey: "",
    dryRun: true,
    fetchImpl: withImages(fakeFetch),
  });
  assert.equal(result.ok, true, result.error);
  assert.equal(result.attempts, 2);
  assert.ok(result.visuals.every((v) => v.dataUrl.startsWith("data:image/jpeg")));
  assert.ok(result.visuals.every((v) => v.source === "pollinations"));
});

test("pipeline échoue proprement si la veille échoue", async () => {
  const result = await runVideoPipeline({
    brand: baseBrand,
    platform: "youtube",
    durationSeconds: 30,
    aspect: "9:16",
    style: "photorealiste",
    apiKey: "",
    dryRun: true,
    fetchImpl: withImages(async () => ({ ok: false, status: 500, text: async () => "", json: async () => ({}) })),
  });
  assert.equal(result.ok, false);
});

test("pipeline image post", async () => {
  const result = await runImagePostPipeline({
    brand: baseBrand,
    platform: "youtube",
    count: 2,
    style: "photorealiste",
    fetchImpl: async () => pollImage(),
    dryRun: true,
  });
  assert.ok(result);
});
