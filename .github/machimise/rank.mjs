import { articleUrl, jst, prefectures, sources } from "./sources.mjs";
import { extract, closure } from "./stores.mjs";

const DAY = 86_400_000;
const windowDays = 180;

function age(date, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date) return Infinity;
  const days = (Date.parse(today) - Date.parse(date)) / DAY;
  return days < 0 ? Infinity : days;
}

function normalize(name) {
  return name.normalize("NFKC").toLowerCase().replace(/[\s・.,！!‐–\-＿_’'「」『』]/gu, "");
}

function aliases(name) {
  const variants = [name, name.replace(/\s+with\s+.+$/i, "")];
  const reading = /^(.+?)[（(]([^（）()]+)[）)](.*)$/.exec(name);
  if (reading && /[a-zA-Z]/.test(reading[1] + reading[2])) {
    variants.push(reading[1] + reading[3], reading[2] + reading[3]);
  }
  return new Set(variants.map(normalize));
}

function combineBranches(stores) {
  const municipality = area => area.replace(/県.+郡/, "県").replace(/^(.+市).+区$/, "$1");
  const groups = [...stores.values()].sort((a, b) => b[0].name.length - a[0].name.length);
  const result = [];
  for (const group of groups) {
    const row = group[0];
    const keys = aliases(row.name);
    const matches = result.filter(other => {
      const main = other[0];
      if (municipality(row.area) !== municipality(main.area)) return false;
      if (/区$/.test(row.area) && /区$/.test(main.area) && row.area !== main.area) return false;
      for (const key of aliases(main.name)) {
        if (keys.has(key)) return true;
        for (const rec of group) {
          const venue = normalize(rec.venue || "");
          if (venue.length >= 3 && key === normalize(rec.name) + venue.replace(/の$/, "") + (key.endsWith("店") ? "店" : "")) return true;
        }
      }
      return false;
    });
    if (matches.length === 1) matches[0].push(...group);
    else result.push(group);
  }
  return result;
}

// Recompute positions every time, never carry yesterday's access bonus into a fresh list.
export function aggregate(editions, prior, now) {
  const today = jst(now);
  const state = {};
  const feeds = [];
  const stores = new Map();
  const closed = new Map();
  for (const source of sources) {
    const { id, label, prefecture } = source;
    const previous = prior[id];
    const fresh = editions[id];
    const observedAt = fresh?.healthy ? now.toISOString() : previous?.observedAt ?? null;
    const access = fresh?.access ? Object.fromEntries(fresh.access.map(row => [row.url, row.position])) : previous?.access ?? {};
    const accessAt = fresh?.access ? now.toISOString() : previous?.accessAt ?? null;
    const articles = new Map((previous?.articles || []).map(a => [a.url, a]));
    const closures = new Map((previous?.closures || []).filter(([,date]) => age(date, today) < windowDays));
    const checked = new Set(previous?.checked || []);
    for (const article of fresh?.articles || []) {
      if (!articleUrl(source, article.url) || !Number.isFinite(age(article.date, today))) continue;
      checked.delete(article.url);
      checked.add(article.url);
      const store = extract(source, article);
      const closing = closure(source, article);
      if (closing) closures.set(normalize(closing), article.date);
      if (store) articles.set(article.url, { ...store, date: article.date, url: article.url });
      else articles.delete(article.url);
    }
    const retained = [...articles.values()].filter(a => articleUrl(source, a.url) && age(a.date, today) < windowDays);
    for (const [name, date] of closures) {
      const key = prefecture + "|" + name;
      if ((closed.get(key) || "") < date) closed.set(key, date);
    }
    state[id] = { observedAt, accessAt, access, checked: [...checked].slice(-300), articles: retained, closures: [...closures] };
    feeds.push({ id, label, ok: !!fresh?.healthy, observedAt });
    for (const row of retained) {
      const key = row.area + "|" + normalize(row.name);
      const group = stores.get(key) ?? [];
      // A short outage must not silently turn yesterday's top story into a permanent winner.
      const position = accessAt && age(jst(accessAt), today) <= 2 ? access[row.url] || null : null;
      group.push({ ...row, prefecture, label, position, positionAt: position ? accessAt : null });
      stores.set(key, group);
    }
  }

  const items = [];
  for (const group of combineBranches(stores)) {
    const newest = [...group].sort((a, b) => b.date.localeCompare(a.date))[0];
    if (group.some(a => closed.get(a.prefecture + "|" + normalize(a.name)) >= newest.date)) continue;
    const canonical = group[0].name;
    const ordered = group.sort((a,b) => (a.position ?? 999) - (b.position ?? 999) || b.date.localeCompare(a.date) || a.url.localeCompare(b.url));
    const best = ordered[0];
    const evidence = ordered.map(({ label, url, date, position, positionAt }) => ({ label, url, date, position, positionAt }));
    const reach = best.position ? 3 * Math.max(0, 19 - best.position) : 0;
    const recent = 30 * (1 - age(newest.date, today) / windowDays);
    const overlap = new Set(evidence.map(e => e.label)).size > 1 ? 16 : 0;
    const score = Math.round((reach + recent + overlap) * 10) / 10;
    const { prefecture, area } = best;
    items.push({ name: canonical, prefecture, area, genre: ordered.find(a => a.genre !== "店舗・施設")?.genre ?? best.genre,
      trendingItem: ordered.find(a => a.trendingItem)?.trendingItem ?? null,
      score, latestDate: newest.date, evidence });
  }
  items.sort((a, b) => b.score - a.score || b.latestDate.localeCompare(a.latestDate) || a.evidence[0].url.localeCompare(b.evidence[0].url));
  return { state, ranking: { version: 1, generatedAt: now.toISOString(), feeds, items } };
}

// Keep a failed/partial scrape from replacing a healthy previous edition.
export function validate(ranking, previous) {
  const { items, feeds } = ranking;
  if (previous && ranking.generatedAt < previous.generatedAt) throw Error("Refusing older edition");
  if (items.length < 30 || items.some(i => !i.name || !i.evidence.length || !Number.isFinite(i.score))) throw Error("Insufficient shop evidence");
  for (const pref of prefectures) {
    const count = items.filter(i => i.prefecture === pref).length;
    const before = previous?.items.filter(i => i.prefecture === pref).length ?? 0;
    if (!count || (count < before * 0.65 && count < 30)) throw Error("Coverage drop: " + pref);
    const daily = sources.filter(s => s.prefecture === pref && s.type === "keizai");
    if (!daily.some(s => feeds.some(f => f.id === s.id && f.ok))) throw Error("No fresh access ranking: " + pref);
  }
  if (!items.some(item => item.evidence.some(e => e.position)) || !items.some(item => age(item.latestDate, jst(ranking.generatedAt)) <= 14)) {
    throw Error("No recent reporting or matching access evidence");
  }
}
