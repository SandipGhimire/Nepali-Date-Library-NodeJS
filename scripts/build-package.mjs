/**
 * Last build step: makes dist/ work for every way of loading the package.
 *
 * - index.node.mjs: ES module entry for Node. It re-exports the CommonJS build, so `import` and
 *   `require` share one NepaliDate class and `instanceof` works across both.
 * - *.d.ts: relative imports get file extensions, which TypeScript needs for ES modules.
 * - *.d.cts: the same types for `require`.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const names = Object.keys(createRequire(import.meta.url)(path.join(dist, "index.cjs"))).filter((name) => name !== "default");

fs.writeFileSync(
  path.join(dist, "index.node.mjs"),
  `import cjs from "./index.cjs";\nexport const { ${names.join(", ")} } = cjs;\nexport default cjs.default;\n`
);

const withExtension = (code, extension) =>
  code.replace(/((?:from|import)\s*\(?\s*")(\.{1,2}\/[^"]+?)(?:\.js)?(")/g, `$1$2${extension}$3`);

for (const file of fs.readdirSync(dist, { recursive: true })) {
  if (!file.endsWith(".d.ts")) continue;
  const fullPath = path.join(dist, file);
  const code = fs.readFileSync(fullPath, "utf-8");
  fs.writeFileSync(fullPath, withExtension(code, ".js"));
  fs.writeFileSync(fullPath.replace(/\.d\.ts$/, ".d.cts"), withExtension(code, ".cjs"));
}
