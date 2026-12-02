import { beforeAll, afterAll, expect, testEach } from "as-test";

let seen = -1;
beforeAll(() => {
  seen = 0;
});
testEach("round trip", 2_000_000, (i: i32) => {
  const low = i & 0xff;
  const high = i >>> 8;
  expect((high << 8) | low).toBe(seen++);
});
afterAll(() => {
  expect(seen).toBe(2_000_000);
  expect(memory.size()).toBeLessThan(256);
});
