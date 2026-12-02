import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = process.cwd();

test("getCliVersion prefers as-test package.json over cwd package.json", async () => {
  const tempRoot = mkdtempSync(path.join(os.tmpdir(), "as-test-version-"));
  const originalCwd = process.cwd();
  try {
    writeFileSync(
      path.join(tempRoot, "package.json"),
      JSON.stringify({ name: "consumer-project", version: "9.9.9" }),
      "utf8",
    );
    process.chdir(tempRoot);

    const util = await import(
      pathToFileURL(path.join(repoRoot, "bin/util.js")).href
    );
    const repoPkg = JSON.parse(
      readFileSync(path.join(repoRoot, "package.json"), "utf8"),
    );

    assert.equal(util.getCliVersion(), repoPkg.version);
  } finally {
    process.chdir(originalCwd);
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("unknown CLI commands fail and explain the error on stderr", () => {
  const result = spawnSync(process.execPath, ["bin/index.js", "tehst"], {
    encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unknown command: tehst/);
});

test("closing a listing's stdout early leaves a successful exit", async () => {
  const child = spawn(process.execPath, ["bin/index.js", "fuzz", "--list"], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.destroy();
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (chunk) => {
    stderr += chunk;
  });
  const [code] = await once(child, "close");
  assert.equal(code, 0, stderr);
  assert.doesNotMatch(stderr, /EPIPE/);
});
