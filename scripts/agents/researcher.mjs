/**
 * Agent 1 — Veille & Viralité.
 * Collecte des tendances via des flux RSS gratuits (Google News RSS + flux configurables).
 * Ne copie jamais un article : produit des sujets notés, filtrés des thèmes à risque.
 */

const GOOGLE_NEWS = "https://news.google.com/rss/search";

export const TREND_THEMES = {
  histoire: ["histoire", "story", "anecdote", "récit", "temoignage", "témoignage"],
  insolite: ["insolite", "incroyable", "surprenant", "étonnant", "etonnant", "bizarre", "record", "curieux"],
  controverse: ["controverse", "débat", "debat", "polémique", "polemique", "avis", "pourquoi"],
  drama: ["drama", "drame", "conflit", "dispute", "révèle", "revele", "scandale", "vérité", "verite", "secret"],
  tendance: ["tendance", "trend", "viral", "2026", "nouveau", "astuce", "conseil", "guide"],
};

const VIRAL_KEYWORDS = [
  "incroyable", "secret", "vérité", "verite", "histoire", "insolite", "record", "surprenant",
  "étonnant", "etonnant", "controverse", "débat", "debat", "polémique", "polemique", "drama",
  "viral", "tendance", "astuce", "conseil", "erreur", "mythe", "preuve", "expérience", "experience",
];

// Thèmes exclus : risques de strike / contenu sensible / désinformation.
export const BLOCKED_TREND_PATTERNS = [
  /suicide/i, /automutilation/i, /attentat/i, /terroris/i, /massacre/i, /génocide/i, /genocide/i,
  /pornograph/i, /porno/i, /pédophil/i, /pedophil/i, /viol\b/i, /meurtre/i, /tuerie/i, /fusillade/i,
  /drogue/i, /stupéfiant/i, /stupefiant/i, /élection/i, /election/i, /présidentielle/i, /presidentielle/i,
  /guerre mondiale/i, /arme nucléaire/i, /complot/i, /théorie du complot/i, /theorie du complot/i,
];

function decodeEntities(text) {
  return String(text || "")
    .replace(/<!\[CDATA\[(.*?)\]\]>/gs, "$1")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

export function stripHtml(text) {
  return decodeEntities(String(text || "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function tagValue(block, tag) {
  const match = new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, "is").exec(block);
  return match ? stripHtml(match[1]) : "";
}

/** Parse un flux RSS 2.0 ou Atom en liste d'articles. */
export function parseRss(xml, { limit = 20 } = {}) {
  const text = String(xml || "");
  const blocks = [
    ...(text.match(/<item\b[\s\S]*?<\/item>/gi) || []),
    ...(text.match(/<entry\b[\s\S]*?<\/entry>/gi) || []),
  ];
  const out = [];
  for (const block of blocks.slice(0, limit)) {
    const title = tagValue(block, "title");
    if (!title) continue;
    let link = tagValue(block, "link");
    if (!link) {
      const href = /<link[^>]*href="([^"]+)"/i.exec(block);
      link = href ? decodeEntities(href[1]) : "";
    }
    const published = tagValue(block, "pubDate") || tagValue(block, "updated") || tagValue(block, "published");
    const source =
      tagValue(block, "source") ||
      (() => {
        try {
          return link ? new URL(link).hostname.replace(/^www\./, "") : "";
        } catch {
          return "";
        }
      })();
    const summary = (tagValue(block, "description") || tagValue(block, "summary")).slice(0, 300);
    out.push({ title, link, source: source.slice(0, 80), publishedAt: published, summary });
  }
  return out;
}

export function normalizeTitle(title) {
  return String(title || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectTheme(text) {
  const lower = String(text || "").toLowerCase();
  for (const [theme, words] of Object.entries(TREND_THEMES)) {
    if (words.some((word) => lower.includes(word))) return theme;
  }
  return "tendance";
}

export function isBlockedTrend(text) {
  const value = String(text || "");
  return BLOCKED_TREND_PATTERNS.some((pattern) => pattern.test(value));
}

/**
 * Note une tendance (0-100) : fraîcheur + mots-clés viraux + correspondance avec les sujets de marque.
 */
export function scoreTrend(item, { topics = [], now = Date.now() } = {}) {
  const title = String(item?.title || "");
  const lower = title.toLowerCase();
  let score = 35;
  if (isBlockedTrend(title)) return 0;
  const keywords = VIRAL_KEYWORDS.filter((word) => lower.includes(word));
  score += Math.min(30, keywords.length * 10);
  const published = Date.parse(item?.publishedAt || "");
  if (Number.isFinite(published)) {
    const ageHours = Math.max(0, (now - published) / 3_600_000);
    score += ageHours <= 6 ? 20 : ageHours <= 24 ? 12 : ageHours <= 72 ? 5 : 0;
  } else {
    score += 4;
  }
  const topicMatch = topics.some((topic) => topic && lower.includes(String(topic).toLowerCase()));
  if (topicMatch) score += 15;
  if (title.length >= 25 && title.length <= 110) score += 5;
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function googleNewsUrl(topic, language = "fr", region = "") {
  const lang = language === "en" ? "en-US" : "fr";
  const gl = region || (language === "en" ? "US" : "FR");
  const ceid = language === "en" ? "US:en" : "FR:fr";
  return `${GOOGLE_NEWS}?q=${encodeURIComponent(topic)}&hl=${lang}&gl=${gl}&ceid=${ceid}`;
}

export function fallbackTrends({ topics = [], brand = "", activity = "" } = {}) {
  const list = (topics.length > 0 ? topics : [activity || brand || "sujet de marque"])
    .map((t) => String(t).trim())
    .filter(Boolean);
  return list.slice(0, 5).map((topic, i) => ({
    title: topic,
    link: "",
    source: "marque",
    publishedAt: "",
    score: 45 - i,
    theme: "marque",
    keywords: [],
  }));
}

/**
 * Récupère et note les tendances. Ne lève jamais : en cas d'échec réseau, retourne un repli « marque ».
 */
export async function fetchTrends({
  topics = [],
  feeds = [],
  language = "fr",
  brand = "",
  activity = "",
  fetchImpl = fetch,
  now = Date.now(),
  limit = 8,
  timeoutMs = 12_000,
} = {}) {
  const cleanTopics = (Array.isArray(topics) ? topics : String(topics || "").split(/[,;\n]/))
    .map((t) => String(t).trim())
    .filter(Boolean)
    .slice(0, 5);
  const customFeeds = (Array.isArray(feeds) ? feeds : String(feeds || "").split(","))
    .map((f) => String(f).trim())
    .filter((f) => /^https?:\/\//i.test(f))
    .slice(0, 8);
  const envFeeds = String(process.env.TREND_RSS_FEEDS || "")
    .split(",")
    .map((f) => f.trim())
    .filter((f) => /^https?:\/\//i.test(f));
  const urls = [
    ...cleanTopics.map((topic) => googleNewsUrl(topic, language)),
    ...new Set([...customFeeds, ...envFeeds]),
  ];
  const errors = [];
  const collected = [];
  const results = await Promise.all(
    urls.map(async (url) => {
      try {
        const response = await fetchImpl(url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; AutoCM-Researcher/1.0; +https://autocm-three.vercel.app)",
            Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) {
          errors.push(`RSS HTTP ${response.status}`);
          return [];
        }
        return parseRss(await response.text(), { limit: 12 });
      } catch (error) {
        errors.push(error instanceof Error ? error.message : "RSS erreur réseau");
        return [];
      }
    }),
  );
  for (const list of results) collected.push(...list);

  const seen = new Set();
  const items = [];
  for (const item of collected) {
    if (!item.title || isBlockedTrend(item.title)) continue;
    const key = normalizeTitle(item.title).split(" ").slice(0, 6).join(" ");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const score = scoreTrend(item, { topics: cleanTopics, now });
    if (score <= 0) continue;
    items.push({
      ...item,
      score,
      theme: detectTheme(item.title),
      keywords: VIRAL_KEYWORDS.filter((word) => item.title.toLowerCase().includes(word)),
    });
  }
  items.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  if (items.length === 0) {
    return { items: fallbackTrends({ topics: cleanTopics, brand, activity }), errors, fallback: true };
  }
  return { items: items.slice(0, Math.max(1, limit)), errors, fallback: false };
}

/** Choisit une tendance en faisant tourner selon le créneau (évite de répéter le même sujet). */
export function pickTrend(items, slot = 0) {
  if (!Array.isArray(items) || items.length === 0) return null;
  const index = ((Math.abs(Math.trunc(slot)) % items.length) + items.length) % items.length;
  return items[index];
}
