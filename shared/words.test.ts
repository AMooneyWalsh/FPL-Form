import { describe, expect, it } from "vitest";
import { pts } from "./words";

describe("pts", () => {
  it("says pt for one, either way", () => {
    expect(pts(1)).toBe("1 pt");
    expect(pts(-1)).toBe("-1 pt");
  });
  it("says pts for everything else", () => {
    expect(pts(0)).toBe("0 pts");
    expect(pts(12)).toBe("12 pts");
  });
});
