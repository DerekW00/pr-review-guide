// Builds the folder `npm/`, which is what `npm publish ./npm` sends.
// It keeps the folder layout of the repository, because the program finds its data files from its own place.
import { chmod, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = new URL("../", import.meta.url);
const out = new URL("npm/", root);
const path = (name, base = root) => fileURLToPath(new URL(name, base));
const manifest = async (name) => JSON.parse(await readFile(path(name), "utf8"));

const repo = await manifest("package.json");
const { dependencies: cli } = await manifest("packages/cli/package.json");
const { dependencies: core } = await manifest("packages/core/package.json");
const { "@prg/core": _bundled, ...dependencies } = { ...core, ...cli };

await rm(out, { recursive: true, force: true });
await mkdir(out);

await build({
  root: path("packages/cli"),
  configFile: false,
  logLevel: "warn",
  resolve: { alias: { "@prg/core": path("packages/core/src/index.ts") } },
  build: {
    ssr: "src/main.ts",
    outDir: path("packages/cli/dist", out),
    emptyOutDir: true,
    target: "node22",
    rolldownOptions: { external: (id) => Object.keys(dependencies).some((name) => id === name || id.startsWith(`${name}/`)) },
  },
});

const copied = ["packages/web/dist", "cards", "cases", "rules", "skills", "docs/demo.gif", "LICENSE", "README.md"];
const samples = ["prs", "guides", "threads", "licenses", "LICENSES.md", "README.md"].map((name) => `fixtures/${name}`);
for (const name of [...copied, ...samples]) await cp(path(name), path(name, out), { recursive: true });

const main = "packages/cli/dist/main.js";
await chmod(path(main, out), 0o755);
await writeFile(
  path("package.json", out),
  `${JSON.stringify(
    {
      name: repo.name,
      version: repo.version,
      description: repo.description,
      license: repo.license,
      homepage: repo.homepage,
      bugs: repo.bugs,
      repository: repo.repository,
      keywords: repo.keywords,
      type: "module",
      engines: repo.engines,
      bin: { [repo.name]: main, prg: main },
      dependencies,
    },
    null,
    2,
  )}\n`,
);
