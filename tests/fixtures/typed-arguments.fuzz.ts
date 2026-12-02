import { expect, fuzz, FuzzSeed } from "as-test";

fuzz("passes f64 without narrowing", (x: f64): void => {
  expect(x).toBe(3.75);
}).generate((_: FuzzSeed, run: (x: f64) => void): void => {
  run(3.75);
});

fuzz("passes i64 and string", (x: i64, s: string): bool => {
  return x == i64.MAX_VALUE && s == "🪿";
}).generate((_: FuzzSeed, run: (x: i64, s: string) => bool): void => {
  expect(run(i64.MAX_VALUE, "🪿")).toBe(true);
});

fuzz("passes three mixed arguments", (x: i64, y: f32, z: f64): void => {
  expect(x).toBe(i64.MIN_VALUE);
  expect(y).toBe(0.5);
  expect(z).toBe(12.25);
}).generate((_: FuzzSeed, run: (x: i64, y: f32, z: f64) => void): void => {
  run(i64.MIN_VALUE, 0.5, 12.25);
});
