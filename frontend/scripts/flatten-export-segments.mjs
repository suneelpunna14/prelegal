/**
 * Works around a Next.js static export bug on Windows (seen in 16.5.1).
 *
 * The export writes each route's prefetch segments as flat files such as
 * out/login/__next.!KHB1YmxpYyk.login.__PAGE__.txt, the names the browser asks
 * for. It builds the name by replacing "/" with "." in the segment's path, but on
 * Windows that path uses "\", so the files land in nested folders instead
 * (out/login/__next.!KHB1YmxpYyk/login/__PAGE__.txt) and every prefetch is a 404.
 *
 * This moves any such nested files to their flat names. Where the export is
 * already right (Linux, including the Docker build) there is nothing to move.
 */
import { readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";

const outDir = path.resolve(import.meta.dirname, "..", "out");

/** Every file under `dir`, as paths relative to it with "/" separators. */
async function filesUnder(dir, prefix = "") {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...(await filesUnder(path.join(dir, entry.name), rel)));
    else files.push(rel);
  }
  return files;
}

async function flatten(dir) {
  let moved = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    if (entry.name.startsWith("__next.")) {
      // __next.<segment>/<rest...> -> __next.<segment>.<rest joined with ".">
      for (const rel of await filesUnder(full)) {
        await rename(path.join(full, ...rel.split("/")), path.join(dir, `${entry.name}.${rel.split("/").join(".")}`));
        moved++;
      }
      await rm(full, { recursive: true });
    } else {
      moved += await flatten(full);
    }
  }
  return moved;
}

if (!(await stat(outDir).catch(() => null))?.isDirectory()) {
  console.error(`No static export at ${outDir}`);
  process.exit(1);
}
const moved = await flatten(outDir);
if (moved > 0) console.log(`Flattened ${moved} prefetch segment file(s) in out/ (Next.js export on Windows).`);
