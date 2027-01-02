import { describe, expect, it } from "bun:test";
import { findPicks, movePick, pickByLetter, placeMenu } from "./pick-list";

const options = ["No folder", "Reading list", "Recipes", "Work"].map((label) => ({ label, value: label }));

describe("the popup's menus", () => {
  it("finds every typed word in any order", () => {
    expect(findPicks(options, " ").length).toBe(4);
    expect(findPicks(options, "list READ").map((o) => o.label)).toEqual(["Reading list"]);
    expect(findPicks(options, "garden")).toEqual([]);
  });

  it("moves with the keys and stops at both ends", () => {
    expect(movePick(0, 3, "ArrowDown")).toBe(1);
    expect(movePick(3, 3, "ArrowDown")).toBe(3);
    expect(movePick(0, 3, "ArrowUp")).toBe(0);
    expect(movePick(1, 3, "End")).toBe(3);
    expect(movePick(1, 3, "a")).toBeNull();
  });

  it("walks through the choices that start with a letter", () => {
    expect(pickByLetter(options, 0, "r")).toBe(1);
    expect(pickByLetter(options, 1, "R")).toBe(2);
    expect(pickByLetter(options, 2, "r")).toBe(1);
    expect(pickByLetter(options, 0, "z")).toBe(-1);
  });

  it("opens below, or above near the bottom, inside the popup", () => {
    const screen = { height: 600, width: 360 };
    const menu = { height: 200, width: 160 };
    expect(placeMenu({ bottom: 100, left: 20, top: 74 }, menu, screen)).toEqual({
      bottom: "auto",
      left: "20px",
      maxHeight: "280px",
      top: "104px",
    });
    expect(placeMenu({ bottom: 520, left: 300, top: 482 }, menu, screen)).toEqual({
      bottom: "122px",
      left: "192px",
      maxHeight: "280px",
      top: "auto",
    });
  });
});
