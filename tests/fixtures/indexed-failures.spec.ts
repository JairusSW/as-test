import { afterAll, expect, testEach } from "as-test";

let seen = 0;
testEach("all fail", 2_000_000, (i: i32) => {
  expect(i).not.toBe(seen++);
});

afterAll(() => {
  expect(seen).toBe(2_000_000);
  expect(memory.size()).toBeLessThan(256);
});
