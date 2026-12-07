const { build } = require("esbuild");
const fs = require("node:fs"),
  path = require("node:path");
const root = path.resolve(__dirname, ".."),
  out = path.join(root, ".runtime/cloud");
fs.mkdirSync(out, { recursive: true });
for (const file of ["LICENSE", "THIRD_PARTY_NOTICES.md"])
  fs.copyFileSync(path.join(root, file), path.join(out, file));
const { createRequire } = require("node:module");
const visited = new Set(),
  licenses = [];
function licensePackage(name, parent = root) {
  const resolver = createRequire(path.join(parent, "package.json"));
  const folder = (resolver.resolve.paths(name + "/package.json") || [])
    .map((base) => path.join(base, name))
    .find((p) => fs.existsSync(path.join(p, "package.json")));
  if (!folder || visited.has(folder)) return;
  visited.add(folder);
  const info = JSON.parse(
    fs.readFileSync(path.join(folder, "package.json"), "utf8"),
  );
  const files = fs
    .readdirSync(folder)
    .filter(
      (file) =>
        /^(LICENSE|LICENCE|COPYING)(\.|$)/i.test(file) &&
        fs.statSync(path.join(folder, file)).isFile(),
    );
  for (const file of files)
    licenses.push(
      info.name +
        " " +
        info.version +
        "\n" +
        fs.readFileSync(path.join(folder, file), "utf8"),
    );
  for (const dependency of Object.keys(info.dependencies || {}))
    licensePackage(dependency, folder);
}
for (const name of [
  "react",
  "react-dom",
  "react-admin",
  "ra-language-chinese",
  "ra-i18n-polyglot",
])
  licensePackage(name);
fs.writeFileSync(
  path.join(out, "THIRD_PARTY_LICENSES.txt"),
  licenses.join("\n\n----------------------------------------\n\n"),
);
const pkg = require("../package.json");
const dependencies = Object.fromEntries(
  [
    "fastify",
    "mysql2",
    "nodemailer",
    "decimal.js",
    "@fastify/cookie",
    "@fastify/rate-limit",
  ].map((name) => [name, pkg.dependencies[name]]),
);
fs.writeFileSync(
  path.join(out, "package.json"),
  JSON.stringify(
    {
      name: "lingxi-cloud",
      private: true,
      type: "module",
      version: pkg.version,
      engines: { node: ">=24" },
      dependencies,
    },
    null,
    2,
  ),
);
Promise.all(
  ["main", "manage"].map((entry) =>
    build({
      entryPoints: [path.join(root, "src/cloud/" + entry + ".ts")],
      outfile: path.join(out, entry + ".mjs"),
      bundle: true,
      packages: "external",
      platform: "node",
      format: "esm",
      target: "node24",
      sourcemap: false,
    }),
  ),
).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
