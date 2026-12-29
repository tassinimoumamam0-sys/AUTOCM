import test from "node:test";
import assert from "node:assert/strict";
import { resolveVideoSpec } from "./platform-rules.mjs";
import {
  backoffMs,
  buildSeoMetadata,
  classifyError,
  computeNextSlot,
  nextAttemptAt,
  planPublish,
} from "./publisher.mjs";

test("buildSeoMetadata borne titre, description, tags et hashtags", () => {
  const spec = resolveVideoSpec({ platform: "youtube", durationSeconds: 60 });
  const script = {
    title: "T".repeat(180),
    description: `${'Description utile. '.repeat(20)}#un #deux #trois #quatre #cinq\n#un`,
    tags: ["a", "b", "#c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "a", "  "],
  };
  const meta = buildSeoMetadata({ script, spec, brand: { brand_name: "Nova" } });
  assert.ok(meta.title.length <= spec.profile.titleMax);
  assert.ok(meta.description.length <= spec.profile.descriptionMax);
  assert.ok(meta.tags.length <= spec.profile.tagsMax);
  assert.ok(meta.hashtags.length <= spec.profile.hashtagsMax);
  assert.equal(new Set(meta.tags).size, meta.tags.length);
  const hashCount = (meta.description.match(/#/g) || []).length;
  assert.ok(hashCount <= 3);
});

test("computeNextSlot respecte heures, jours et fuseau", () => {
  // Mardi 23/12/2026 10:00 UTC = 11:00 Paris → prochain créneau 18:00 Paris = 17:00 UTC.
  const now = new Date("2026-12-23T10:00:00.000Z");
  const slot = computeNextSlot({ now, timezone: "Europe/Paris", preferredTimes: ["09:00", "18:00"], allowedDays: [1, 2, 3, 4, 5, 6, 7] });
  assert.equal(slot, "2026-12-23T17:00:00.000Z");
  const second = computeNextSlot({ now, timezone: "Europe/Paris", preferredTimes: ["09:00", "18:00"], allowedDays: [1, 2, 3, 4, 5, 6, 7], skip: 1 });
  assert.equal(second, "2026-12-24T08:00:00.000Z");
  // Samedi non autorisé → lundi.
  const monday = computeNextSlot({
    now: new Date("2026-12-26T10:00:00.000Z"),
    timezone: "Europe/Paris",
    preferredTimes: ["09:00"],
    allowedDays: [1, 2, 3, 4, 5],
  });
  assert.equal(monday, "2026-12-28T08:00:00.000Z");
});

test("planPublish gère dry-run, brouillon privé et plateformes non activées", () => {
  const spec = resolveVideoSpec({ platform: "youtube", durationSeconds: 30 });
  const meta = { title: "Titre", tags: ["a"] };
  const dry = planPublish({ platform: "youtube", spec, dryRun: true, draft: true, metadata: meta, scheduleAt: "2026-12-24T17:00:00.000Z" });
  assert.equal(dry.supported, true);
  assert.equal(dry.dryRun, true);
  assert.equal(dry.draft, true);
  assert.equal(dry.visibility, "private");
  assert.ok(dry.actions.some((a) => a.action === "dry-run"));
  const auto = planPublish({ platform: "youtube", spec, dryRun: false, draft: false, metadata: meta });
  assert.equal(auto.visibility, "public");
  assert.ok(auto.actions.some((a) => a.action === "upload"));
  const tiktok = planPublish({ platform: "tiktok", spec, dryRun: false, metadata: meta });
  assert.equal(tiktok.supported, false);
  assert.equal(tiktok.manual, true);
  assert.ok(tiktok.actions[0].reason.includes("TikTok"));
});

test("classifyError et backoff pilotent la file d'attente", () => {
  assert.equal(classifyError(0).retryable, true);
  assert.equal(classifyError(429).retryable, true);
  assert.equal(classifyError(503).retryable, true);
  assert.equal(classifyError(403, "posts.insert not allowed").manual, true);
  assert.equal(classifyError(403, "quota exceeded").retryable, true);
  assert.equal(classifyError(400).retryable, false);
  assert.equal(classifyError(404, "Method not found").retryable, false);
  assert.equal(classifyError(400, "Method not found").retryable, false);
  assert.equal(classifyError(405).retryable, false);
  assert.equal(backoffMs(1), 120_000);
  assert.ok(backoffMs(3) > backoffMs(1));
  assert.equal(nextAttemptAt(1, 1_000_000), new Date(1_120_000).toISOString());
});
