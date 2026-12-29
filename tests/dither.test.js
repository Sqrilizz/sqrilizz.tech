import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { DITHER_PALETTE, ditherGrid } from "../src/lib/dither-pattern.js";

describe("dither covers", () => {
  test("produces a deterministic grid of palette indexes", () => {
    const first = ditherGrid("lorgarctl:Rust", 34, 15);
    const second = ditherGrid("lorgarctl:Rust", 34, 15);
    assert.equal(first.length, 34 * 15);
    assert.deepEqual([...first], [...second]);
    assert.ok([...first].every((value) => value < DITHER_PALETTE.length));
  });

  test("changes the pattern with the project seed", () => {
    const first = ditherGrid("lorgarctl:Rust", 34, 15);
    const second = ditherGrid("ffind:Rust", 34, 15);
    assert.notDeepEqual([...first], [...second]);
  });

  test("uses both dark and bright ends of the jade palette", () => {
    const cells = [...ditherGrid("kindle-linux-chroot:Shell", 34, 15)];
    assert.ok(cells.some((value) => value <= 2));
    assert.ok(cells.some((value) => value >= 5));
  });
});
