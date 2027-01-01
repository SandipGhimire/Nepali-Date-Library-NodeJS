/** Installs the packed package like a user would and loads it every supported way. Run `pnpm build` first. */
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../..", import.meta.url));
const tsc = path.join(root, "node_modules", "typescript", "bin", "tsc");
let app;

const write = (name, code) => fs.writeFileSync(path.join(app, name), code);

/** Runs a file with plain Node and returns what it printed. */
function run(name, code) {
  write(name, code);
  const result = spawnSync(process.execPath, [name], { cwd: app, encoding: "utf-8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

before(() => {
  app = fs.mkdtempSync(path.join(os.tmpdir(), "nepali-date-package-"));
  // One command string, because npm is a .cmd file on Windows and needs a shell there.
  const output = execFileSync(`npm pack --ignore-scripts --json --pack-destination "${app}"`, { cwd: root, encoding: "utf-8", shell: true });
  const installed = path.join(app, "node_modules", "nepali-date-library");
  fs.mkdirSync(installed, { recursive: true });
  const [tarball] = fs.readdirSync(app).filter((name) => name.endsWith(".tgz"));
  assert.ok(tarball, output);
  execFileSync("tar", ["-xzf", path.join("..", "..", tarball), "--strip-components=1"], { cwd: installed });
});

after(() => app && fs.rmSync(app, { recursive: true, force: true }));

test("ES modules: the documented named imports work", () => {
  const code = `import { NepaliDate, ADtoBS, BStoAD, defineConstants } from "nepali-date-library";
    console.log(new NepaliDate(2081, 5, 29).format("YYYY-MM-DD"), ADtoBS("2024-10-15"), BStoAD("2081-06-29"), typeof defineConstants);`;
  assert.equal(run("named.mjs", code), "2081-06-29 2081-06-29 2024-10-15 function");
});

test("ES modules: the default import is NepaliDate", () => {
  const code = `import Default, { NepaliDate } from "nepali-date-library";
    console.log(Default === NepaliDate, new Default(2081, 0, 1).getYear());`;
  assert.equal(run("default.mjs", code), "true 2081");
});

test("CommonJS: require works", () => {
  const code = `const { NepaliDate, BStoAD, default: Default } = require("nepali-date-library");
    console.log(Default === NepaliDate, BStoAD("2081-06-29"));`;
  assert.equal(run("require.cjs", code), "true 2024-10-15");
});

test("import and require share one NepaliDate class", () => {
  const code = `import { createRequire } from "node:module";
    import { NepaliDate } from "nepali-date-library";
    const other = createRequire(import.meta.url)("nepali-date-library").NepaliDate;
    console.log(NepaliDate === other, new NepaliDate(new other(2081, 0, 1)).format("YYYY-MM-DD"));`;
  assert.equal(run("shared.mjs", code), "true 2081-01-01");
});

test("every entry exports the same names", () => {
  const code = `import { createRequire } from "node:module";
    import * as node from "nepali-date-library";
    import * as browser from "nepali-date-library/dist/index.mjs";
    const cjs = createRequire(import.meta.url)("nepali-date-library");
    console.log(JSON.stringify([node, browser, cjs].map((m) => Object.keys(m).sort())));`;
  const [node, browser, cjs] = JSON.parse(run("names.mjs", code));
  assert.ok(node.length > 15);
  assert.deepEqual(node, browser);
  assert.deepEqual(node, cjs);
});

test("package.json and files in dist can still be loaded directly", () => {
  const code = `console.log(require("nepali-date-library/package.json").name, typeof require("nepali-date-library/dist/index.cjs").NepaliDate);`;
  assert.equal(run("deep.cjs", code), "nepali-date-library function");
});

for (const platform of ["browser", "node"]) {
  test(`bundled for ${platform}`, async () => {
    write("bundle.mjs", `import { BStoAD } from "nepali-date-library"; console.log(BStoAD("2081-06-29"));`);
    const result = await build({
      absWorkingDir: app,
      entryPoints: ["bundle.mjs"],
      bundle: true,
      platform,
      format: "esm",
      outfile: `out-${platform}.mjs`,
      metafile: true,
      logLevel: "silent",
    });
    if (platform === "browser") {
      const inputs = Object.keys(result.metafile.inputs);
      assert.ok(inputs.some((file) => file.endsWith("dist/index.mjs")) && !inputs.some((file) => file.endsWith(".cjs")), inputs.join());
    }
    const code = fs.readFileSync(path.join(app, `out-${platform}.mjs`), "utf-8");
    assert.equal(run(`run-${platform}.mjs`, code), "2024-10-15");
  });
}

// The last line fails to compile if the types fall back to "any".
const typed = `import Default, { NepaliDate, BStoAD } from "nepali-date-library";
import type { NepaliConstants } from "nepali-date-library";
class Mine extends NepaliDate { hello(): string { return "hi"; } }
export const a: string = new Mine(2081, 0, 1).addDays(1).hello() + BStoAD("2081-01-01");
export const b: number = new Default(2081, 0, 1).getYear();
export type C = NepaliConstants;
// @ts-expect-error getYear() returns a number
export const c: string = new NepaliDate().getYear();
`;

for (const [label, file, options] of [
  ["nodenext ES module", "types.mts", ["--module", "nodenext"]],
  ["nodenext CommonJS", "types.cts", ["--module", "nodenext"]],
  ["bundler", "bundler.ts", ["--module", "esnext", "--moduleResolution", "bundler"]],
  ["node10 (older projects)", "legacy.ts", ["--module", "commonjs", "--moduleResolution", "node10", "--ignoreDeprecations", "6.0"]],
]) {
  test(`types: ${label}`, () => {
    write(file, typed);
    const args = [tsc, "--noEmit", "--strict", "--target", "es2020", "--ignoreConfig", ...options, file];
    const result = spawnSync(process.execPath, args, { cwd: app, encoding: "utf-8" });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
}
