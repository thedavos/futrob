import { describe, expect, it } from "vite-plus/test";
import { inBatches, uniqueByKey, uniqueInKeyOrder } from "./write-batches.ts";

const row = (key: string, version: number) => ({ key, version });
const keyOf = (value: { readonly key: string }) => value.key;

describe("write batches", () => {
  it("splits rows into consecutive bounded batches", () => {
    expect(inBatches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(inBatches([], 2)).toEqual([]);
    expect(inBatches(Array.from({ length: 250 }, () => 0)).map((batch) => batch.length)).toEqual([
      100, 100, 50,
    ]);
  });

  it("keeps one row per key, first or last, in the given order", () => {
    const rows = [row("b", 1), row("a", 1), row("b", 2)];
    expect(uniqueByKey(rows, keyOf, "first")).toEqual([row("b", 1), row("a", 1)]);
    expect(uniqueByKey(rows, keyOf, "last")).toEqual([row("b", 2), row("a", 1)]);
  });

  it("orders by key, whatever the order of arrival, without changing the input", () => {
    const rows = [row("b", 1), row("a", 1), row("c", 1)];
    expect(uniqueInKeyOrder(rows, keyOf, "last").map(keyOf)).toEqual(["a", "b", "c"]);
    expect(rows.map(keyOf)).toEqual(["b", "a", "c"]);
  });
});
