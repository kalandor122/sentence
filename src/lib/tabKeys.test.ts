import { describe, expect, it } from "vitest";
import { nextTabIndex } from "./tabKeys";

const COUNT = 9;

describe("tablist keyboard navigation", () => {
  it("steps forward and wraps with ArrowRight", () => {
    expect(nextTabIndex("ArrowRight", 0, COUNT)).toBe(1);
    expect(nextTabIndex("ArrowRight", COUNT - 1, COUNT)).toBe(0);
  });

  it("steps back and wraps with ArrowLeft", () => {
    expect(nextTabIndex("ArrowLeft", 1, COUNT)).toBe(0);
    expect(nextTabIndex("ArrowLeft", 0, COUNT)).toBe(COUNT - 1);
  });

  it("jumps to the first tab with Home", () => {
    expect(nextTabIndex("Home", 1, COUNT)).toBe(0);
    expect(nextTabIndex("Home", COUNT - 1, COUNT)).toBe(0);
  });

  it("jumps to the last tab with End", () => {
    expect(nextTabIndex("End", 0, COUNT)).toBe(COUNT - 1);
    expect(nextTabIndex("End", 1, COUNT)).toBe(COUNT - 1);
  });

  it("ignores keys that do not move the roving tab stop", () => {
    expect(nextTabIndex("Enter", 0, COUNT)).toBeNull();
    expect(nextTabIndex(" ", 0, COUNT)).toBeNull();
    expect(nextTabIndex("End", 0, 0)).toBeNull();
  });
});
