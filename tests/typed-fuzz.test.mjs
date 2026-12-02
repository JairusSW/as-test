import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("fuzz generators preserve void, wide numerics and managed arguments at every arity", () => {
  const result = spawnSync(
    process.execPath,
    [
      "bin/index.js",
      "fuzz",
      "tests/fixtures/typed-arguments.fuzz.ts",
      "--runs",
      "10",
      "--mode",
      "node:bindings",
      "--seed",
      "1337",
    ],
    { encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } },
  );
  if (result.error) throw result.error;
  const output = result.stdout + result.stderr;
  assert.equal(result.status, 0, output);
  assert.match(output, /Fuzz:\s+0 failed,\s+0 skipped,\s+30 total/);
});
