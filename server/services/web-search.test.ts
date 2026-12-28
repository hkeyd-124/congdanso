import { describe, expect, it } from "vitest";
import { parseBing, parseDdgLite, parseSearxng } from "./web-search";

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
