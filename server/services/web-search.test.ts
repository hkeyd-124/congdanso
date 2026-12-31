import { describe, expect, it } from "vitest";
import { filterVietnamese, isVietnameseResult, parseBing, parseDdgLite, parseSearxng, searchRelevance } from "./web-search";

describe("parseSearxng", () => {
  it("reads title, url and content from the JSON payload", () => {
    const out = parseSearxng({
      results: [
        { title: "Truyện Kiều", url: "https://vi.wikipedia.org/wiki/Truyện_Kiều", content: "Đoạn trường tân thanh" },
        { title: "Nguyễn Du", url: "https://vi.wikisource.org/wiki/Nguyễn_Du", content: "Nhà thơ" },
      ],
    });
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({
      title: "Truyện Kiều",
      url: "https://vi.wikipedia.org/wiki/Truyện_Kiều",
      snippet: "Đoạn trường tân thanh",
    });
  });

  it("drops entries with no url, no title, or a non-http url", () => {
    const out = parseSearxng({
      results: [
        { title: "ok", url: "https://example.com/a", content: "x" },
        { title: "no url", url: "", content: "x" },
        { title: "", url: "https://example.com/b", content: "x" },
        { title: "javascript", url: "javascript:alert(1)", content: "x" },
      ],
    });
    expect(out.map((r) => r.url)).toEqual(["https://example.com/a"]);
  });

  it("removes duplicate urls and honours the limit", () => {
    const results = Array.from({ length: 10 }, (_, i) => ({
      title: `T${i}`,
      url: `https://example.com/${i}`,
      content: "c",
    }));
    const out = parseSearxng({ results: [...results, results[0]] }, 3);
    expect(out).toHaveLength(3);
    expect(new Set(out.map((r) => r.url)).size).toBe(3);
  });

  it("returns an empty list for a malformed payload", () => {
    expect(parseSearxng(null)).toEqual([]);
    expect(parseSearxng({})).toEqual([]);
    expect(parseSearxng({ results: "nope" })).toEqual([]);
  });
});

describe("parseDdgLite", () => {
  const html = `
    <a rel="nofollow" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.thivien.net%2Fa&amp;rut=x" class='result-link'>Thi Viện</a>
    <td class='result-snippet'><b>Truyện</b> <b>Kiều</b> &amp; bạn</td>
    <a rel="nofollow" href="https://example.com/b" class='result-link'>Ví dụ</a>
    <td class='result-snippet'>Mô tả</td>`;

  it("unwraps the duckduckgo redirect and strips the snippet tags", () => {
    const out = parseDdgLite(html);
    expect(out).toHaveLength(2);
    expect(out[0].url).toBe("https://www.thivien.net/a");
    expect(out[0].title).toBe("Thi Viện");
    expect(out[0].snippet).toBe("Truyện Kiều & bạn");
    expect(out[1].url).toBe("https://example.com/b");
  });
});

describe("parseBing", () => {
  const html = `
    <ol>
      <li class="b_algo"><h2><a href="https://www.bing.com/ck/a?!&&p=1&u=a1aHR0cHM6Ly9leGFtcGxlLmNvbS9h&ntb=1">Kết quả A</a></h2><p>Đoạn A</p></li>
      <li class="b_algo"><h2><a href="https://example.com/b?q=1">Kết quả B</a></h2><p>Đoạn B</p></li>
    </ol>`;

  it("decodes the bing click redirect and keeps plain links", () => {
    const out = parseBing(html);
    expect(out).toHaveLength(2);
    expect(out[0].url).toBe("https://example.com/a");
    expect(out[0].title).toBe("Kết quả A");
    expect(out[0].snippet).toBe("Đoạn A");
    expect(out[1].url).toBe("https://example.com/b?q=1");
  });
});

describe("filterVietnamese", () => {
  it("keeps .vn domains even without diacritics", () => {
    expect(
      isVietnameseResult({ title: "Truyen Kieu", url: "https://thivien.vn/truyen-kieu", snippet: "" }),
    ).toBe(true);
  });

  it("keeps pages whose title or snippet has Vietnamese diacritics", () => {
    expect(
      isVietnameseResult({ title: "Truyện Kiều – Nguyễn Du", url: "https://example.com/a", snippet: "" }),
    ).toBe(true);
    expect(
      isVietnameseResult({ title: "Poem", url: "https://example.com/b", snippet: "Đoạn trường tân thanh" }),
    ).toBe(true);
  });

  it("drops English pages on non-.vn domains", () => {
    expect(
      isVietnameseResult({ title: "The Tale of Kieu", url: "https://en.wikipedia.org/wiki/The_Tale_of_Kieu", snippet: "Vietnamese epic poem" }),
    ).toBe(false);
  });

  it("filters a mixed list and keeps order", () => {
    const out = filterVietnamese([
      { title: "English", url: "https://example.com/en", snippet: "no diacritics" },
      { title: "Thi Viện", url: "https://www.thivien.net/x", snippet: "Truyện Kiều" },
      { title: "Báo", url: "https://vnexpress.vn/y", snippet: "" },
    ]);
    expect(out.map((r) => r.url)).toEqual(["https://vnexpress.vn/y", "https://www.thivien.net/x"]);
  });
});

describe("filterVietnamese — stricter language checks", () => {
  it("rejects a result whose snippet is in Russian even if the title has diacritics", () => {
    expect(
      isVietnameseResult({
        title: "Truyện Kiều — Nguyễn Du - YouTube",
        url: "https://www.youtube.com/playlist?list=PLKozGtbDe9_U",
        snippet: "Truyện Kiều — Nguyễn Du. 3 видео 0 просмотров Обновлено сегодня. Сохранить плейлист.",
      }),
    ).toBe(false);
  });

  it("rejects non-Vietnamese Wikimedia language subdomains", () => {
    expect(
      isVietnameseResult({
        title: "The Tale of Kieu",
        url: "https://en.wikipedia.org/wiki/The_Tale_of_Kieu",
        snippet: "Vietnamese epic poem",
      }),
    ).toBe(false);
  });

  it("does not promote .vn domains ahead of other Vietnamese pages automatically", () => {
    const out = filterVietnamese([
      { title: "Thi Viện – Truyện Kiều", url: "https://www.thivien.net/x", snippet: "Nguyễn Du" },
      { title: "Tin mới", url: "https://example.vn/y", snippet: "Bản tin hôm nay" },
    ]);
    expect(out.map((r) => r.url)).toEqual(["https://www.thivien.net/x", "https://example.vn/y"]);
  });
});


describe("searchRelevance", () => {
  it("ranks exact title matches above unrelated results", () => {
    const exact = searchRelevance("bài hát âm thầm bên em của ai", { title: "Âm thầm bên em – Wikipedia tiếng Việt", url: "https://vi.wikipedia.org/wiki/Am_tham_ben_em", snippet: "Âm thầm bên em là bài hát do ca sĩ Sơn Tùng M-TP sáng tác." });
    const unrelated = searchRelevance("bài hát âm thầm bên em của ai", { title: "Châu Thâm", url: "https://vi.wikipedia.org/wiki/Chau_Tham", snippet: "Nam ca sĩ người Trung Quốc nổi tiếng với chất giọng." });
    expect(exact).toBeGreaterThan(unrelated);
  });
  it("scores unrelated pages below the display threshold", () => {
    expect(searchRelevance("bài hát âm thầm bên em", { title: "Châu Thâm", url: "https://example.vn", snippet: "Nam ca sĩ người Trung Quốc." })).toBeLessThan(2.5);
  });
});
