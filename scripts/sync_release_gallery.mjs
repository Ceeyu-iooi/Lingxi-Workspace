// Node 24 strips types. Build and UI share the exact same parsing and filtering.
import { mkdir, writeFile, rename } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { currentPublicTags } from "../frontend/app/release-feed.ts";
const dest = fileURLToPath(new URL("../static/developer/", import.meta.url));
const rows = await currentPublicTags();
await mkdir(dest, { recursive: true });
const tmp = dest + "/releases." + process.pid + ".tmp";
await writeFile(
  tmp,
  JSON.stringify(
    { schema: 1, repo: "Ceeyu-iooi/Lingxi-Workspace", entries: rows },
    null,
    2,
  ) + "\n",
);
await rename(tmp, dest + "/releases.json");
console.log(rows.length + " release entries.");
