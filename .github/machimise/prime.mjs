// Optional local first run. Reuse metadata for checking the extraction without re-fetching articles.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { collectAll } from "./sources.mjs";

const initial = await readFile(".cache/initial.json", "utf8").then(JSON.parse).catch(error => {
  if (error.code !== "ENOENT") throw error;
});
const now = new Date(initial?.now ?? Date.now());
const editions = await collectAll({}, now, { prime: true }, initial?.editions);
await mkdir(".cache", { recursive: true });
await writeFile(".cache/initial.json", JSON.stringify({ now, editions }));
