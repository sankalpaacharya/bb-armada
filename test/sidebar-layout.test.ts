import { describe, expect, it } from "vitest";
import {
  SIDEBAR_SECTIONS,
  isSectionOpen,
  isShelfOpen,
  toggled,
} from "../lib/sidebar-layout";

describe("sidebar sections", () => {
  it("lists exactly two sections, Captains then Threads", () => {
    expect(SIDEBAR_SECTIONS).toEqual(["captains", "threads"]);
  });

  it("opens a section until the user folds it", () => {
    expect(isSectionOpen({}, "captains")).toBe(true);
    expect(isSectionOpen({}, "threads")).toBe(true);
    expect(isSectionOpen({ threads: false }, "threads")).toBe(false);
    expect(isSectionOpen({ threads: false }, "captains")).toBe(true);
  });
});

describe("thread shelves", () => {
  it("keeps every shelf folded until the user opens it", () => {
    expect(isShelfOpen({}, "inactive")).toBe(false);
    expect(isShelfOpen({}, "snoozed")).toBe(false);
    expect(isShelfOpen({}, "settled")).toBe(false);
  });

  it("remembers a shelf the user opened", () => {
    expect(isShelfOpen({ snoozed: true }, "snoozed")).toBe(true);
    expect(isShelfOpen({ snoozed: true }, "inactive")).toBe(false);
  });
});

describe("toggled", () => {
  it("flips one key and leaves the rest", () => {
    expect(toggled({ a: true, b: false }, "a", true)).toEqual({
      a: false,
      b: false,
    });
    expect(toggled({}, "c", false)).toEqual({ c: true });
  });
});
