import { parseDocument, parseFeed, DomUtils } from "htmlparser2";
import { setTimeout as delay } from "node:timers/promises";

export const prefectures = ["長崎県", "福岡県", "佐賀県", "熊本県"];
export const sources = [
  ["nagasaki", "長崎", "長崎市", "長崎"],
  ["saga", "佐賀", "佐賀市", "佐賀"],
  ["kumamoto", "熊本", "熊本市", "熊本"],
  ["hakata", "福岡", "福岡市博多区", "博多"],
  ["tenjin", "福岡", "福岡市中央区", "天神"],
  ["kokura", "福岡", "北九州市", "小倉"],
].map(([id, pref, area, name]) => ({
  id, prefecture: pref + "県", area, label: name + "経済新聞", host: id + ".keizai.biz", type: "keizai",
})).concat([
  ["nagasaki", "長崎", "長崎市"], ["sasebo", "長崎", "佐世保市"], ["saga", "佐賀", "佐賀市"],
  ["kumamotochuo-higashi", "熊本", "熊本市"], ["fukuokachuo", "福岡", "福岡市中央区・城南区"], ["kurume", "福岡", "久留米市"],
].map(([id, pref, area]) => ({
  id: "go-" + id, prefecture: pref + "県", area, label: "号外NET " + area, host: id + ".goguynet.jp", type: "go",
})), [
  { id: "kumaon", type: "kumaon", label: "くまもとオンライン", host: "kumaon.kumamoto.jp", prefecture: "熊本県", path: "/feed" },
  { id: "sanpo", type: "sanpo", label: "ながさきさんぽ", host: "www.nagasaki-sanpo.com", prefecture: "長崎県", path: "/category/openclose/feed/" },
], ["nagasaki", "fukuoka", "saga", "kumamoto"].map((slug, i) => ({
  id: "open-" + slug, type: "open", label: "開店閉店.com", host: "kaiten-heiten.com", prefecture: prefectures[i],
  path: "/category/" + slug + "/feed/",
})));

export function jst(date) {
  return new Date(date).toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
}

export function articleUrl(source, value) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    const format = source.type === "keizai" ? /^\/headline\/\d+\/$/ :
      source.type === "go" ? /^\/\d{4}\/\d{2}\/\d{2}\/[^/]+\/$/ : /^\/[\w%-]+\/?$/;
    return url.origin === "https://" + source.host && !url.username && !url.password && !url.search && !url.hash &&
      format.test(url.pathname);
  } catch { return false; }
}

export async function request(url) {
  const response = await fetch(url, {
    redirect: "error", signal: AbortSignal.timeout(15_000),
    headers: { "user-agent": "MachiMise/1.0 (+https://ktmryo1.github.io/honda-lab/machimise/)" },
  });
  if (!response.ok || !response.body) throw Error("HTTP " + response.status);
  const parts = [];
  let size = 0;
  for await (const part of response.body) {
    size += part.byteLength;
    if (size > 3 * 1024 * 1024) throw Error("Response too large");
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
}

export function readList(body, source, access) {
  const id = access ? "accessItems" : "headlineItems";
  const list = DomUtils.getElementById(id, parseDocument(body).children);
  if (!list) throw Error("Missing " + id);
  const anchors = DomUtils.getElementsByTagName("a", list.children);
  const rows = [];
  for (const a of anchors) {
    const url = a.attribs.href;
    const heading = DomUtils.getElementsByTagName("h2", a.children)[0];
    if (!articleUrl(source, url) || !heading) continue;
    const position = access ? Number(a.attribs["data-id"]) : null;
    if (access && (!Number.isInteger(position) || position < 1 || position > 100)) throw Error("Invalid access position");
    rows.push({ url, title: DomUtils.textContent(heading).trim(), position });
  }
  if (rows.length < 3 || (access && new Set(rows.map(r => r.position)).size !== rows.length)) throw Error("Invalid " + id);
  return rows;
}

export function readFeed(body, source, now) {
  if (/<!DOCTYPE|<!ENTITY/i.test(body) || !/<\/rss>\s*$/i.test(body)) throw Error("Invalid RSS");
  const feed = parseFeed(body);
  if (!feed?.items?.length) throw Error("No feed items");
  return feed.items.flatMap(item => {
    if (!articleUrl(source, item.link) || !item.title || !(item.pubDate <= now)) return [];
    return [{ url: item.link, date: jst(item.pubDate), title: item.title,
      description: ["keizai", "open"].includes(source.type) ? (item.description || "").replace(/(?:TEL|電話番号)\s*[\d()-]+/g, "").slice(0,160) : "" }];
  });
}

export function readArticle(body, url) {
  const doc = parseDocument(body);
  const meta = prop => DomUtils.findOne(e => e.name === "meta" && e.attribs.property === prop, doc.children)?.attribs.content;
  const time = DomUtils.getElementsByTagName("time", doc.children)[0];
  const date = time && DomUtils.textContent(time).trim().replaceAll(".", "-");
  const title = meta("og:title");
  if (!title || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error("Missing headline date or name");
  return { url, date, title, description: meta("og:description") || "" };
}

// Fetch bounded, public metadata only. Do not download media or republish headlines or excerpts.
export async function collect(source, previous, now, { prime = false, get = request, pause = 1200 } = {}) {
  const base = "https://" + source.host;
  const warnings = [];
  let requests = 0;
  async function read(path, parse) {
    if (requests++) await delay(pause);
    try { return parse(await get(base + path)); }
    catch (error) {
      warnings.push(path + ": " + error.message);
      return null;
    }
  }
  const feed = await read(source.path ?? (source.type === "go" ? "/category/cat_openclose/feed/" : "/rss.xml"), s => readFeed(s, source, now));
  const articles = new Map((feed || []).map(a => [a.url, a]));
  if (source.type === "open" && prime && feed) {
    for (let page = 2; page <= (source.prefecture === "福岡県" ? 2 : 6); page++) {
      const extra = await read(source.path + "?paged=" + page, s => readFeed(s, source, now));
      if (!extra?.length || articles.has(extra[0].url)) break;
      for (const article of extra) articles.set(article.url, article);
    }
  }
  if (source.type !== "keizai") return { articles: [...articles.values()], warnings, access: null, healthy: !!feed?.length };

  const access = await read("/access/", s => readList(s, source, true));
  const candidates = [...(access || [])];
  // Daily runs pick up new stories via RSS. Only backfill earlier coverage on initial setup.
  if (prime) {
    for (const section of ["gourmet/archives/1/", "shopping/archives/1/", "gourmet/archives/2/", "gourmet/archives/3/"]) {
      if (source.prefecture === "福岡県" && section !== "gourmet/archives/1/") break;
      const list = await read("/" + section, s => readList(s, source, false));
      if (list) candidates.push(...list);
    }
  }
  const checked = new Set(previous?.checked || []);
  const limit = prime ? 48 : 5;
  let fetched = 0;
  for (const { url, title } of candidates) {
    if (articles.has(url) || checked.has(url) || !/[「『]/.test(title) || /ランキング|閉店|休業|閉館|閉業|イベント|企画展|期間限定|ポップアップ|祭り|募集|年間PV|大会/.test(title)) continue;
    if (++fetched > limit || warnings.length >= 4) break;
    const article = await read(new URL(url).pathname, s => readArticle(s, url));
    if (article) articles.set(url, article);
  }
  return { articles: [...articles.values()], warnings, access, healthy: !!access && !!feed?.length };
}

export async function collectAll(previous, now, options, result = {}) {
  const queue = sources.filter(s => !result[s.id] && s.type !== "open");
  async function worker() {
    while (queue.length) {
      const source = queue.shift();
      const data = await collect(source, previous[source.id], now, options);
      result[source.id] = data;
      console.log(source.id, data.articles.length, "articles,", data.access?.length ?? "-", "positions", data.warnings.join(", "));
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  for (const source of sources.filter(s => s.type === "open" && !result[s.id])) {
    await delay(1200);
    const data = await collect(source, previous[source.id], now, options);
    result[source.id] = data;
    console.log(source.id, data.articles.length, "articles", data.warnings.join(", "));
  }
  return result;
}
