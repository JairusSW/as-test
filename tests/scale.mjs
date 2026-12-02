import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { after, test } from "node:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

// Intentional failures should leave users' normal reports and crash records alone.
mkdirSync(".as-test", { recursive: true });
const output = mkdtempSync(".as-test/scale-");
after(() => rmSync(output, { recursive: true, force: true }));
const config = JSON.parse(readFileSync("as-test.config.json", "utf8"));
config.output = output + "/";
config.fuzz.crashDir = path.join(output, "crashes");
config.fuzz.corpusDir = path.join(output, "corpus");
const configPath = path.join(output, "config.json");
writeFileSync(configPath, JSON.stringify(config));

function check(args, status, expected) {
  const result = spawnSync(
    process.execPath,
    ["bin/index.js", ...args, "--config", configPath],
    {
      encoding: "utf8",
      env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
    },
  );
  if (result.error) throw result.error;
  const output = result.stdout + result.stderr;
  assert.equal(result.status, status, output);
  assert.match(output, expected);
  return output;
}

test("two million indexed cases per runtime fit below 16 MiB of linear memory", () => {
  check(
    [
      "test",
      "tests/fixtures/indexed-scale.spec.ts",
      "--mode",
      "node:bindings,node:wasi",
      "--disable",
      "coverage",
      "--no-cache",
    ],
    0,
    /Tests:\s+0 failed,\s+0 skipped,\s+4000004 total/,
  );
});

test("two million failures keep bounded diagnostics and exact totals", () => {
  const output = check(
    [
      "test",
      "tests/fixtures/indexed-failures.spec.ts",
      "--mode",
      "node:wasi",
      "--disable",
      "coverage",
      "--no-cache",
    ],
    1,
    /Tests:\s+2000000 failed,\s+0 skipped,\s+2000002 total/,
  );
  assert.match(output, /all fail > 31#1/);
  assert.doesNotMatch(output, /all fail > 32#1/);
});

test("two million assertion-only and two million failing fuzz iterations", () => {
  const output = check(
    [
      "fuzz",
      "tests/fixtures/bounded-memory.fuzz.ts",
      "--mode",
      "node:bindings",
      "--runs",
      "2000000",
      "--seed",
      "1337",
    ],
    1,
    /Fuzz:\s+2000000 failed,\s+0 skipped,\s+4000000 total/,
  );
  assert.match(output, /first 32 of 2000000 failed iterations/);
  assert.match(output, /--fuzzer intentional-failure --seed 1337 --runs 1/);
});
