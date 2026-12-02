import { afterAll, beforeAll, expect, testEach } from "..";

const values: i32[] = [i32.MIN_VALUE, -1, 0, 1, i32.MAX_VALUE];
let seen: i32 = -1;

beforeAll(() => {
  seen = 0;
});

testEach("round trip signed values", values.length, (index: i32) => {
  const value = values[index];
  expect(~~value).toBe(value);
  expect(seen++).toBe(index);
});

afterAll(() => {
  expect(seen).toBe(values.length);
});
