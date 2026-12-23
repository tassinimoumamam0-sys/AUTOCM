import test from "node:test";
import assert from "node:assert/strict";
import { runImagePostPipeline, runVideoPipeline, summarizeVideoResult } from "./orchestrator.mjs";

// Tests hors ligne : le rendu Nova s'exécute en mémoire (ici dans le runner de test).
process.env.IMAGE_PROVIDER = "local";

const brand = {
  brand_name: "Nova Studio",
  activity: "conseils vidéo",
  description: "Studio de formation vidéo.",
  audience: "créateurs",
  tone: "amical",
  language: "fr",
  topics: "montage",
  banned_words: "",
  goal: "notoriete",
  mode: "validation",
  image_style: "illustration",
};

const okRss = async () => ({
  ok: true,
  status: 200,
  text: async () => `<rss><channel><item><title>Astuce tendance pour mieux monter ses vidéos</title><link>https://example.com/x</link><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`,
});

test("dry-run complet sans clé : pipeline vidéo 9 agents, aucune publication", async () => {
  const result = await runVideoPipeline({
    brand,
    platform: "youtube",
    durationSeconds: 15,
    aspect: "9:16",
    dryRun: true,
    apiKey: "",
    allowPaidImages: false,
    fetchImpl: okRss,
  });
  assert.equal(result.ok, true, result.error);
  assert.equal(result.status, "dry_run");
  assert.equal(result.dryRun, true);
  assert.equal(result.script.target_duration, 15);
  assert.equal(result.qa.verdict, "pass", result.qa.reasons.join("; "));
  assert.equal(result.publishPlan.dryRun, true);
  assert.equal(result.publishPlan.draft, true);
  assert.equal(result.publishPlan.actions[0].action, "dry-run");
  assert.ok(result.visuals.every((v) => v.dataUrl.startsWith("data:image/png")));
  const summary = summarizeVideoResult(result);
  assert.equal(summary.spec.durationSeconds, 15);
  assert.equal(summary.editing.targetDuration, 15);
  assert.ok(summary.qa.checks.length > 10);
  // Aucune donnée binaire dans le résumé.
  assert.ok(!JSON.stringify(summary).includes("data:image"));
});

test("boucle QA : une première réponse avec prix inventé est révisée puis passe", async () => {
  let call = 0;
  const prompts = [];
  const fetchImpl = async (url, options) => {
    if (String(url).includes("news.google.com")) return okRss();
    call += 1;
    prompts.push(String(options.body));
    const script = {
      topic: "Montage",
      title: "Une astuce de montage qui change tout",
      description: call === 1 ? "Une astuce à 99 € seulement. #montage" : "Une astuce simple et gratuite à appliquer. #montage",
      tags: ["montage", "astuce", "vidéo", "rétention"],
      hook: "Voici l'astuce de montage que personne n'explique.",
      thumbnail_text: "La vraie astuce",
      scenes: [1, 2, 3].map((i) => ({
        narration: `Astuce ${i} : gardez un plan clair, rythmé et utile pour le spectateur.`,
        visual_prompt: `Nova, veste bleue, dans un studio lumineux, plan ${i}`,
        on_screen_text: `Astuce ${i}`,
      })),
      cta: "Suivez pour plus d'astuces.",
    };
    return {
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(script) }] } }] }),
      text: async () => "",
    };
  };
  const result = await runVideoPipeline({
    brand,
    platform: "youtube",
    durationSeconds: 15,
    aspect: "9:16",
    dryRun: true,
    apiKey: "k",
    allowPaidImages: false,
    fetchImpl,
  });
  assert.equal(result.ok, true, result.error);
  assert.equal(result.attempts, 2);
  assert.equal(call, 2);
  assert.match(prompts[1], /Fix these QA issues/);
  assert.ok(result.qa.verdict === "pass");
});

test("boucle QA : après épuisement des révisions, le contenu part en brouillon (blocked)", async () => {
  const fetchImpl = async (url, options) => {
    if (String(url).includes("news.google.com")) return okRss();
    void options;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    topic: "Test",
                    title: "Titre avec un prix",
                    description: "Une offre à 50 € pour tout le monde. #a #b #c #d",
                    tags: ["a", "b", "c"],
                    thumbnail_text: "Prix choc",
                    scenes: [1, 2, 3].map((i) => ({
                      narration: `Scène ${i} avec un discours correct mais une offre à 50 € dedans.`,
                      visual_prompt: `Nova dans un studio, plan ${i}`,
                      on_screen_text: `Plan ${i}`,
                    })),
                    cta: "Suivez.",
                  }),
                },
              ],
            },
          },
        ],
      }),
      text: async () => "",
    };
  };
  const result = await runVideoPipeline({
    brand,
    platform: "youtube",
    durationSeconds: 15,
    aspect: "9:16",
    dryRun: true,
    apiKey: "k",
    allowPaidImages: false,
    maxRevisions: 1,
    fetchImpl,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, "blocked");
  assert.equal(result.attempts, 2);
  assert.ok(result.qa.verdict === "revise" || result.qa.verdict === "block");
});

test("pipeline posts images : N images + style + légende + QA", async () => {
  const result = await runImagePostPipeline({
    brand,
    count: 2,
    style: "aquarelle",
    topic: "organisation",
    platform: "youtube",
    aspect: "4:5",
    apiKey: "",
    provider: "local",
    dryRun: true,
  });
  assert.equal(result.ok, true, result.qa.reasons.join("; "));
  assert.equal(result.status, "dry_run");
  assert.equal(result.carousel.count, 2);
  assert.equal(result.carousel.style, "aquarelle");
  assert.equal(result.carousel.slides.length, 2);
  assert.match(result.content, /#/);
  assert.equal(result.qa.verdict, "pass");
});
