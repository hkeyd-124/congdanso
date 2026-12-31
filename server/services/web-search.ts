// ── Web search for the "Tôn trọng bản quyền" app (thẻ 3) ──────────────────
//
// The app's search box needs the first few WEB results for a student's keyword,
// shown inside the app (no page change). There is no Google Custom Search key,
// so this asks free, key-less sources in order and returns the first that
// answers with usable results:
//
//   1. searxng.world  — a SearXNG instance with the JSON API enabled (best
//                       quality for Vietnamese queries).
//   2. lite.duckduckgo.com — DuckDuckGo's no-JS HTML endpoint.
//   3. www.bing.com — last resort, HTML.
//
// Wikipedia is queried separately by the browser (its API sends CORS headers);
// this service only covers the web results. Every provider is best-effort: a
// failure or a changed page shape returns an empty list, never an exception,
// and the caller shows whatever it got.

import { outboundFetch } from "../_core/fetch";

export interface WebResult {
  title: string;
  url: string;
  snippet: string;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const HEADERS = {
  "User-Agent": UA,
  Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
  "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8",
};

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)));
}

function stripTags(s: string): string {
  return decodeEntities(s.replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

/** DuckDuckGo wraps result links as //duckduckgo.com/l/?uddg=<encoded target>. */
function unwrapDdg(href: string): string {
  try {
    let h = href;
    if (h.startsWith("//")) h = "https:" + h;
    const u = new URL(h);
    if (/(^|\.)duckduckgo\.com$/.test(u.hostname) && u.pathname.startsWith("/l/")) {
      const target = u.searchParams.get("uddg");
      if (target) return decodeURIComponent(target);
    }
    return h;
  } catch {
    return href;
  }
}

/** Bing wraps result links as bing.com/ck/a?...&u=a1<base64url target>. */
function unwrapBing(href: string): string {
  try {
    const u = new URL(href);
    if (/(^|\.)bing\.com$/.test(u.hostname) && u.pathname.startsWith("/ck/")) {
      const enc = u.searchParams.get("u");
      if (enc && enc.startsWith("a1")) {
        const b64 = enc.slice(2).replace(/-/g, "+").replace(/_/g, "/");
        const pad = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
        const decoded = Buffer.from(pad, "base64").toString("utf8");
        if (/^https?:\/\//.test(decoded)) return decoded;
      }
    }
    return href;
  } catch {
    return href;
  }
}

// ── Vietnamese-only filter ────────────────────────────────────────────────
// The app is for Vietnamese students, so a web result must be a Vietnamese
// page: either a .vn domain, or a page whose title/snippet carries Vietnamese
// diacritics (the strongest cheap signal that the page is written in
// Vietnamese). Everything else is dropped.
const VN_DIACRITIC =
  /[\u00C0-\u00C3\u00C8-\u00CA\u00CC-\u00CD\u00D2-\u00D5\u00D9-\u00DA\u00DD\u00E0-\u00E3\u00E8-\u00EA\u00EC-\u00ED\u00F2-\u00F5\u00F9-\u00FA\u00FD\u0102\u0103\u0110\u0111\u0128\u0129\u0168\u0169\u01A0\u01A1\u01AF\u01B0\u1EA0-\u1EF9]/;

// Scripts that are never Vietnamese: Cyrillic, Thai, kana, CJK, Hangul, Arabic.
const NON_LATIN =
  /[\u0400-\u04FF\u0E00-\u0E7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0600-\u06FF]/g;

// Language subdomains of the Wikimedia projects that are not Vietnamese.
const NON_VN_WIKI =
  /^(en|ru|fr|de|zh|ja|ko|es|it|pt|nl|pl|ar|th|id|ms)\.(wikipedia|wikisource|wiktionary|wikibooks|wikiquote)\.org$/;

function isNonVietnameseScript(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (!letters.length) return false;
  const foreign = text.match(NON_LATIN) ?? [];
  return foreign.length / letters.length > 0.2;
}

export function isVietnameseResult(r: WebResult): boolean {
  let host = "";
  try {
    host = new URL(r.url).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (NON_VN_WIKI.test(host)) return false;
  if (host === "vn" || host.endsWith(".vn")) return true;
  const text = `${r.title} ${r.snippet}`;
  if (isNonVietnameseScript(text)) return false;
  return VN_DIACRITIC.test(r.title) || VN_DIACRITIC.test(r.snippet);
}

/** Keep Vietnamese-language results without a blanket .vn ranking boost. */
export function filterVietnamese(list: WebResult[]): WebResult[] {
  return list.filter(isVietnameseResult);
}

function normalizeSearchText(value: string): string {
  return value.toLocaleLowerCase("vi").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

export function searchRelevance(query: string, item: WebResult): number {
  const q = normalizeSearchText(query);
  const title = normalizeSearchText(item.title);
  const snippet = normalizeSearchText(item.snippet);
  const ignored = ["la", "cua", "ai", "the", "va", "cho", "em", "can", "tim", "thong", "tin"];
  const tokens = [...new Set(q.split(/\s+/).filter((token) => token.length > 1 && !ignored.includes(token)))];
  if (!tokens.length) return 0;
  const titleHits = tokens.filter((token) => title.includes(token)).length;
  const snippetHits = tokens.filter((token) => snippet.includes(token)).length;
  const phraseBonus = title.includes(q) ? 8 : snippet.includes(q) ? 4 : 0;
  return (titleHits / tokens.length) * 9 + (snippetHits / tokens.length) * 3 + phraseBonus;
}

function cleanResults(list: WebResult[], limit: number): WebResult[] {
  const seen = new Set<string>();
  const out: WebResult[] = [];
  for (const r of list) {
    const url = (r.url || "").trim();
    const title = (r.title || "").trim();
    if (!/^https?:\/\//.test(url) || !title) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({ title, url, snippet: (r.snippet || "").trim() });
    if (out.length >= limit) break;
  }
  return out;
}

/** SearXNG JSON: { results: [{ title, url, content }] }. */
export function parseSearxng(json: unknown, limit = 5): WebResult[] {
  const results = (json as { results?: unknown })?.results;
  if (!Array.isArray(results)) return [];
  return cleanResults(
    results.map((r) => {
      const o = r as Record<string, unknown>;
      return {
        title: String(o.title ?? ""),
        url: String(o.url ?? ""),
        snippet: String(o.content ?? ""),
      };
    }),
    limit,
  );
}

export function parseDdgLite(html: string, limit = 5): WebResult[] {
  const titles: { url: string; title: string }[] = [];
  const snippets: string[] = [];

  const reA = /<a\s+([^>]*class=['"]result-link['"][^>]*)>([\s\S]*?)<\/a>/g;
  let m: RegExpExecArray | null;
  while ((m = reA.exec(html))) {
    const href = /href="([^"]+)"/.exec(m[1]);
    titles.push({
      url: href ? unwrapDdg(decodeEntities(href[1])) : "",
      title: stripTags(m[2]),
    });
  }

  const reS = /<td[^>]*class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/g;
  while ((m = reS.exec(html))) snippets.push(stripTags(m[1]));

  return cleanResults(
    titles.map((t, i) => ({ ...t, snippet: snippets[i] ?? "" })),
    limit,
  );
}

export function parseBing(html: string, limit = 5): WebResult[] {
  const out: WebResult[] = [];
  const re = /<li class="b_algo"[\s\S]*?(?=<li class="b_algo"|<\/ol>)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const block = m[0];
    const h = /<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(block);
    if (!h) continue;
    const p = /<p[^>]*>([\s\S]*?)<\/p>/.exec(block);
    out.push({
      url: unwrapBing(decodeEntities(h[1])),
      title: stripTags(h[2]),
      snippet: p ? stripTags(p[1]) : "",
    });
  }
  return cleanResults(out, limit);
}

async function fromSearxng(q: string, limit: number): Promise<WebResult[]> {
  const res = await outboundFetch(
    `https://searxng.world/search?q=${encodeURIComponent(q)}&format=json&language=vi-VN`,
    { headers: HEADERS, timeoutMs: 12_000 },
  );
  if (!res.ok) return [];
  return parseSearxng(await res.json(), limit);
}

async function fromDdgLite(q: string, limit: number): Promise<WebResult[]> {
  const res = await outboundFetch(
    `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}&kl=vn-vi`,
    { headers: HEADERS, timeoutMs: 12_000 },
  );
  if (!res.ok) return [];
  return parseDdgLite(await res.text(), limit);
}

async function fromBing(q: string, limit: number): Promise<WebResult[]> {
  const res = await outboundFetch(
    `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=vi&cc=VN`,
    { headers: HEADERS, timeoutMs: 12_000 },
  );
  if (!res.ok) return [];
  return parseBing(await res.text(), limit);
}

const PROVIDERS: Array<(q: string, limit: number) => Promise<WebResult[]>> = [
  fromSearxng,
  fromDdgLite,
  fromBing,
];

/**
 * First `limit` VIETNAMESE web results for `query`. Never throws: a network
 * failure or a changed page shape returns an empty list, and the caller shows
 * what it has. Each provider is asked for extra results so that, after the
 * Vietnamese filter drops non-Vietnamese pages, there are still `limit` left;
 * providers are tried in order until enough Vietnamese results are collected.
 */
export async function searchWeb(query: string, limit = 5): Promise<WebResult[]> {
  const q = query.trim();
  if (!q) return [];
  const batches = await Promise.all(PROVIDERS.map(async (provider) => {
    try { return await provider(q, Math.max(limit * 4, 20)); }
    catch { return []; }
  }));
  const seen = new Set<string>();
  return filterVietnamese(batches.flat())
    .filter((r) => {
      const key = r.url.replace(/#.*$/, "").replace(/\/$/, "").toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((r) => ({ ...r, score: searchRelevance(q, r) }))
    .filter((r) => r.score >= 2.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ title, url, snippet }) => ({ title, url, snippet }));
}
