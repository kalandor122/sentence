import { afterEach, describe, expect, it, vi } from "vitest";
import { RECENT_PROJECTS_KEY, writeRecentProjects } from "./recent";

const projects = [
  { path: "browser://workspace", name: "Draft", openedAt: "2026-11-29T00:00:00.000Z" },
];

function stubSetItem(setItem: (key: string, value: string) => void) {
  vi.stubGlobal("localStorage", { setItem });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("recent projects", () => {
  it("stores the list under the recent key", () => {
    const written: Array<[string, string]> = [];
    stubSetItem((key, value) => written.push([key, value]));
    writeRecentProjects(projects);
    expect(written).toEqual([[RECENT_PROJECTS_KEY, JSON.stringify(projects)]]);
  });

  it("ignores a blocked storage quota", () => {
    stubSetItem(() => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    });
    expect(() => writeRecentProjects(projects)).not.toThrow();
  });
});
