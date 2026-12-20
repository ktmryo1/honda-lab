import assert from "node:assert/strict";
import { test } from "node:test";
import { aggregate, validate } from "./rank.mjs";
import { sources, readArticle, readFeed, readList, articleUrl, collect } from "./sources.mjs";
import { extract } from "./stores.mjs";

const source = id => sources.find(s => s.id === id);
const saga = source("saga");
const now = new Date("2026-12-19T15:30:00Z");
const shop = (id = 1, name = "サンプル屋", date = "2026-12-17") => ({
  title: "佐賀市にカフェ「" + name + "」", description: "カフェ「" + name + "」（佐賀市中央）がオープンした。",
  date, url: "https://saga.keizai.biz/headline/" + id + "/",
});
const edition = (articles, access = []) => ({ articles, access, healthy: true });
const first = shop();
const go = { title: "【佐賀市】「サンプル屋」がオープン", date: first.date, url: "https://saga.goguynet.jp/2026/12/17/sample/" };

test("RSS publication date is JST, links are bound to publisher and path", () => {
  const xml = '<rss version="2.0"><channel><title>News</title><item><link>' + first.url +
    '</link><title>店</title><pubDate>Sat, 19 Dec 2026 15:01:00 GMT</pubDate></item></channel></rss>';
  assert.equal(readFeed(xml, saga, now)[0].date, "2026-12-20");
  assert.deepEqual(readFeed(xml, saga, new Date("2026-11-30")), []);
  assert.throws(() => readFeed("<!DOCTYPE rss>" + xml, saga, now));
  for (const url of ["https://saga.keizai.biz.invalid/headline/1/", "javascript:alert(1)", "https://a@saga.keizai.biz/headline/1/", "https://saga.keizai.biz/admin/"]) {
    assert.equal(articleUrl(saga, url), false);
  }
});

test("read the access list only and take the explicit ranking, never sidebar order", () => {
  const html = '<a href="' + first.url + '">ヘッダー</a><ul id="accessItems">' +
    [2,1,3].map(n => '<li><a data-id="'+n+'" href="'+shop(n).url+'"><h2>記事</h2></a></li>').join("") + "</ul>";
  assert.deepEqual(readList(html, saga, true).map(x => x.position), [2,1,3]);
  assert.throws(() => readList(html.replace("accessItems","sidebar"), saga, true));
  assert.throws(() => readList(html.replace('id="2"', 'id="3"'), saga, true));
  assert.equal(readArticle('<meta property="og:title" content="題"><time>2026.12.16</time>', first.url).date, "2026-12-16");
});

test("quotes for venue, product, or event are not automatically shops", () => {
  assert.equal(extract(saga, { title: "駅に「おやつ」", description: "新施設「駅前広場」（佐賀市）の専門店「おやつ」が開店" }).name, "おやつ");
  assert.equal(extract(saga, { title: "「喫茶A」が新商品「プリン」", description: "喫茶店「喫茶A」（佐賀市）が新商品「プリン」を発売" }).name, "喫茶A");
  for (const title of ["年間PVランキング「サンプル屋」", "「サンプル屋」が閉店", "展示会「おやつ」", "期間限定出店「コーヒー」"]) {
    assert.equal(extract(saga, { ...first, title }), undefined);
  }
  assert.equal(extract(source("open-nagasaki"), { title:"【開店】県外店", description:"神奈川県川崎市" }), undefined);
  assert.equal(extract(source("open-nagasaki"), { title:"【開店】空港店", description:"長崎県大村市" }).area, "長崎県大村市");
});

test("duplicates, reading variants, dates, expired access rank and multi-source boost", () => {
  const access = [{ url: first.url, position: 2 }];
  const input = { saga: edition([first, first, shop(2,"未来","2026-12-21"),shop(3,"過去","2026-05-13"),shop(4,"不正","2026-11-31")], access) };
  const merged = aggregate({ ...input, "go-saga": edition([{ ...go, title: "【佐賀市】「Sample（サンプル屋）」がオープン" }]) }, {}, now);
  assert.equal(merged.ranking.items.length, 1);
  assert.equal(merged.ranking.items[0].evidence.length, 2);
  assert.equal(merged.ranking.items[0].score, 96.5);
  assert.equal(aggregate({ saga: edition([]) }, merged.state, now).ranking.items[0].score, 45.5);
  assert.equal(aggregate({}, merged.state, now).ranking.items[0].score, 96.5);
  assert.equal(aggregate({}, merged.state, new Date("2026-12-23")).ranking.items[0].evidence[0].position, null);
  assert.throws(() => validate(merged.ranking));
});

test("change in source access order reorders existing entries, later closure excludes shop", () => {
  const other = shop(2,"サンプル屋 駅前店");
  const initial = aggregate({ saga: edition([first, other], [{ url: first.url, position: 1 }]) }, {}, now);
  const after = aggregate({ saga: edition([], [{ url: other.url, position: 2 }]) }, initial.state, now);
  assert.equal(initial.ranking.items.length, 2);
  assert.equal(initial.ranking.items[0].name, "サンプル屋");
  assert.equal(after.ranking.items[0].name, "サンプル屋 駅前店");
  const closed = aggregate({ "go-saga": edition([{ ...go, title: "【佐賀市】「サンプル屋」が閉店" }]) }, after.state, now);
  assert.deepEqual(closed.ranking.items.map(i => i.name), ["サンプル屋 駅前店"]);
});

test("network/markup failures return no fictitious observations and cannot publish an empty result", async () => {
  const failed = await collect(saga, {}, now, { get: async () => { throw Error("offline"); }, pause: 0 });
  assert.equal(failed.healthy, false);
  assert.equal(failed.access, null);
  assert.throws(() => validate(aggregate({ saga: failed }, {}, now).ranking));
});
