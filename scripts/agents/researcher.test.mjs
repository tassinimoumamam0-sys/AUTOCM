import test from "node:test";
import assert from "node:assert/strict";
import { fetchTrends, googleNewsUrl, parseRss, pickTrend, scoreTrend } from "./researcher.mjs";

const RSS = `<?xml version="1.0"?><rss><channel>
<item><title>Histoire incroyable : le secret des créateurs vidéo</title><link>https://example.com/a</link><pubDate>${new Date().toUTCString()}</pubDate><description>&lt;p&gt;Résumé&lt;/p&gt;</description></item>
<item><title>Attentat : contenu violent à éviter</title><link>https://example.com/b</link><pubDate>${new Date().toUTCString()}</pubDate></item>
<item><title>Astuce tendance pour organiser ses vidéos</title><link>https://example.com/c</link><pubDate>${new Date(Date.now() - 3600_000).toUTCString()}</pubDate></item>
</channel></rss>`;

test("parseRss extrait titre, lien, date et source", () => {
  const items = parseRss(RSS);
  assert.equal(items.length, 3);
  assert.equal(items[0].title, "Histoire incroyable : le secret des créateurs vidéo");
  assert.equal(items[0].link, "https://example.com/a");
  assert.ok(items[0].publishedAt);
});

test("scoreTrend favorise la fraîcheur et les mots viraux, bloque les thèmes à risque", () => {
  const now = Date.now();
  const fresh = scoreTrend({ title: "Histoire incroyable et secret viral", publishedAt: new Date(now - 3600_000).toUTCString() }, { now, topics: ["histoire"] });
  const old = scoreTrend({ title: "Une actualité ordinaire du mois dernier", publishedAt: new Date(now - 40 * 86400_000).toUTCString() }, { now });
  assert.ok(fresh > 60);
  assert.ok(fresh > old);
  assert.equal(scoreTrend({ title: "Attentat en direct" }, { now }), 0);
});

test("fetchTrends interroge Google News RSS, filtre et trie les tendances", async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return { ok: true, status: 200, text: async () => RSS };
  };
  const result = await fetchTrends({ topics: ["création vidéo"], language: "fr", fetchImpl });
  assert.equal(calls.length, 1);
  assert.match(calls[0], /news\.google\.com\/rss\/search\?q=cr%C3%A9ation%20vid%C3%A9o/);
  assert.equal(result.fallback, false);
  assert.ok(result.items.length >= 2);
  assert.ok(!result.items.some((i) => /attentat/i.test(i.title)));
  assert.ok(result.items[0].score >= result.items[1].score);
});

test("fetchTrends retombe sur les sujets de marque si le réseau échoue", async () => {
  const fetchImpl = async () => {
    throw new Error("réseau coupé");
  };
  const result = await fetchTrends({ topics: ["organisation"], brand: "AutoCM", activity: "conseils", fetchImpl });
  assert.equal(result.fallback, true);
  assert.equal(result.items[0].title, "organisation");
  assert.equal(result.items[0].source, "marque");
  assert.ok(result.errors.length > 0);
});

test("googleNewsUrl et pickTrend sont déterministes", () => {
  assert.match(googleNewsUrl("test", "en"), /hl=en-US&gl=US&ceid=US:en/);
  const items = [{ title: "a" }, { title: "b" }, { title: "c" }];
  assert.equal(pickTrend(items, 4).title, "b");
  assert.equal(pickTrend(items, 9).title, "a");
});
