/**
 * Builds a small Next.js site with the packed package and loads its pages.
 * Next.js has its own rules for mixing ES modules and CommonJS. Run `pnpm build` first. Needs the network.
 */
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
let app;

const write = (name, code) => {
  fs.mkdirSync(path.dirname(path.join(app, name)), { recursive: true });
  fs.writeFileSync(path.join(app, name), code);
};

const content = `
import Default, { NepaliDate, ADtoBS } from "nepali-date-library";
const text = [Default === NepaliDate, new NepaliDate(2081, 6, 15).format("DD MMMM YYYY"), ADtoBS("2024-10-31")].join(" ");
`;
const expected = "true 15 Kartik 2081 2081-07-15";

before(() => {
  app = fs.mkdtempSync(path.join(os.tmpdir(), "nepali-date-next-"));
  execFileSync(`npm pack --ignore-scripts --pack-destination "${app}"`, { cwd: root, shell: true, stdio: "ignore" });
  const [tarball] = fs.readdirSync(app).filter((name) => name.endsWith(".tgz"));
  write("package.json", '{ "private": true }');
  write("app/layout.js", "export default function Layout({ children }) { return <html><body>{children}</body></html>; }");
  write("app/server/page.js", `${content}\nexport const dynamic = "force-dynamic";\nexport default function Page() { return <p>{text}</p>; }`);
  write("app/client/page.js", `"use client";\n${content}\nexport default function Page() { return <p>{text}</p>; }`);
  write("app/api/route.js", `${content}\nexport const dynamic = "force-dynamic";\nexport const GET = () => new Response(text);`);
  execFileSync(`npm install --no-audit --no-fund next@16 react@19 react-dom@19 "./${tarball}"`, { cwd: app, shell: true, stdio: "ignore" });
});

after(() => app && fs.rmSync(app, { recursive: true, force: true }));

const freePort = () =>
  new Promise((resolve) => {
    const probe = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

for (const bundler of ["turbopack", "webpack"]) {
  test(`Next.js with ${bundler}: server page, client page and route handler`, async () => {
    const next = path.join("node_modules", "next", "dist", "bin", "next");
    const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };
    fs.rmSync(path.join(app, ".next"), { recursive: true, force: true });
    const build = spawnSync(process.execPath, [next, "build", `--${bundler}`], { cwd: app, encoding: "utf-8", env });
    assert.equal(build.status, 0, build.stdout + build.stderr);

    const port = await freePort();
    const server = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", String(port)], { cwd: app, env, stdio: "ignore" });
    try {
      const get = async (page) => {
        for (let attempt = 0; ; attempt++) {
          try {
            return await fetch(`http://127.0.0.1:${port}${page}`);
          } catch (error) {
            if (attempt === 50) throw error;
            await new Promise((resolve) => setTimeout(resolve, 200));
          }
        }
      };
      for (const page of ["/server", "/client", "/api"]) {
        const response = await get(page);
        assert.equal(response.status, 200, page);
        assert.ok((await response.text()).includes(expected), page);
      }
    } finally {
      server.kill();
    }
  });
}
