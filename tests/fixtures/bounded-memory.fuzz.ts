import { expect, fuzz } from "as-test";

fuzz('assertions fit in "16 MiB"', (): void => {
  expect(memory.size()).toBeLessThan(256);
});

fuzz("intentional failure", (): bool => false);
