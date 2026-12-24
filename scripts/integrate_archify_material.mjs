// Run after re-rendering the two Archify documents.
import { readFile, writeFile } from "node:fs/promises";
for (const name of ["system", "gitflow"]) {
  const path = new URL(
    "../static/developer/" + name + ".html",
    import.meta.url,
  );
  const html = await readFile(path, "utf8");
  const output = (
    html.includes("archify-material.js")
      ? html
      : html.replace(
          "</head>",
          '<link rel="stylesheet" href="archify-material.css"><script defer src="archify-material.js"></script>\n</head>',
        )
  ).replace(/[\t ]+$/gm, "");
  if (output !== html) await writeFile(path, output);
}
