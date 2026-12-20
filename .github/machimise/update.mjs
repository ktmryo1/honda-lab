import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { collectAll, prefectures } from "./sources.mjs";
import { aggregate, validate } from "./rank.mjs";

const init = process.argv.includes("--initial");
const dir = resolve(process.env.RANKING_DIR || ".cache/output");
const read = async name => JSON.parse(await readFile(join(dir, name), "utf8"));
async function save(name, value) {
  const file = join(dir, name);
  const temp = file + "." + process.pid + ".tmp";
  await writeFile(temp, JSON.stringify(value) + "\n", { flag: "wx" });
  await rename(temp, file);
}

let previous, prior, now, editions;
if (init) {
  const seed = JSON.parse(await readFile(".cache/initial.json", "utf8"));
  now = new Date(seed.now);
  editions = seed.editions;
  prior = {};
  await mkdir(dir, { recursive: true });
  try {
    await read("ranking.json");
    throw Error("Initial import requires a new directory.");
  } catch (e) { if (e.code !== "ENOENT") throw e; }
} else {
  previous = await read("ranking.json");
  prior = await read("sources.json");
  now = new Date();
  editions = await collectAll(prior, now);
}
const { ranking, state } = aggregate(editions, prior, now);
validate(ranking, previous);
for (const pref of prefectures) {
  const items = ranking.items.filter(i => i.prefecture === pref);
  console.log(pref, items.length, "candidates,", items.filter(i => i.evidence.some(e => e.position)).length, "in access lists");
}
console.log(ranking.generatedAt, ranking.items.length, "stores,", ranking.feeds.filter(f => f.ok).length, "/", ranking.feeds.length, "feeds");
await save("sources.json", state);
await save("ranking.json", ranking);
