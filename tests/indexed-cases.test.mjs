import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";

function fixture(t, source) {
  const dir = mkdtempSync(".as-test/indexed-");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const spec = path.join(dir, "index.spec.ts");
  writeFileSync(spec, source);
  const config = path.join(dir, "config.json");
  writeFileSync(
    config,
    JSON.stringify({
      input: [spec],
      output: dir + "/out/",
      coverage: false,
      buildOptions: { target: "wasi" },
      runOptions: { runtime: { cmd: "node .as-test/runners/default.wasi.js" } },
    }),
  );
  return (...args) => {
    const result = spawnSync(
      process.execPath,
      ["bin/index.js", "test", spec, "--config", config, "--no-cache", ...args],
      {
        encoding: "utf8",
        env: { ...process.env, NO_COLOR: "1" },
      },
    );
    if (result.error) throw result.error;
    return { status: result.status, output: result.stdout + result.stderr };
  };
}

test("indexed cases count all outcomes and preserve selected failure indices", (t) => {
  const run = fixture(
    t,
    `
    import { testEach, expect, xexpect, test } from "as-test";
    testEach("indexed", 42, (i: i32) => {
      if (i == 0) return;
      if (i == 1) { xexpect(i).toBe(0); return; }
      if (i == 2) { test("child", () => { expect(true).toBe(true); }); return; }
      expect(i).toBe(-1).skip().toBe(i);
      expect(i).toBe(i);
    });
  `,
  );
  const result = run();
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /Tests:\s+39 failed,\s+1 skipped,\s+80 total/);
  assert.match(result.output, /Suites:\s+40 failed,\s+1 skipped,\s+44 total/);
  assert.match(result.output, /indexed > 34#1/);
  assert.doesNotMatch(result.output, /indexed > 35#1/);
  const selected = run("--suite", "indexed/34");
  assert.equal(selected.status, 1, selected.output);
  assert.match(selected.output, /Tests:\s+1 failed,\s+0 skipped,\s+2 total/);
});

test("file hooks surround a focused group and indexed cases run per-case hooks", (t) => {
  const run = fixture(
    t,
    `
    import { beforeAll, afterAll, beforeEach, afterEach, only, testEach, expect } from "as-test";
    let state = 0;
    beforeAll(() => { state = 10; });
    beforeEach(() => { state++; }, ["test"]);
    afterEach(() => { state++; }, ["test"]);
    testEach("filtered", 1, (_: i32) => { expect(false).toBe(true); });
    only("focused", () => {
      testEach("empty", 0, (_: i32) => { expect(false).toBe(true); });
      testEach("rows", 3, (i: i32) => { expect(state).toBe(11 + 2 * i); });
    });
    afterAll(() => { expect(state).toBe(16); });
  `,
  );
  const result = run();
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /Tests:\s+0 failed,\s+0 skipped,\s+4 total/);
});

test("indexed snapshots have stable, distinct keys and logged cases keep their output", (t) => {
  const run = fixture(
    t,
    `
    import { testEach, expect, log } from "as-test";
    testEach("rows", 3, (index: i32) => {
      expect(index).toMatchSnapshot();
      expect(index + 1).toMatchSnapshot();
      if (index == 1) log("middle case");
    });
  `,
  );
  const created = run("--create-snapshots");
  assert.equal(created.status, 0, created.output);
  assert.match(created.output, /6 created/);
  const matched = run("--show-logs");
  assert.equal(matched.status, 0, matched.output);
  assert.match(matched.output, /6 matched/);
  assert.match(matched.output, /middle case/);
  assert.match(matched.output, /Tests:\s+0 failed,\s+0 skipped,\s+6 total/);
});
