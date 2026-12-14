import { describe, it, expect } from "vitest";
import { defaults, parseDecor, ordered, rowsOf } from "./showcase";

describe("escaparate personal", () => {
  it.each([0, 1, 2, 3, 4, 5, 6])("presenta %i destacados sin repetir ni ocultar ninguno", (n) => {
    const items = Array.from({ length: n }, (_, i) => i);
    const mobile = rowsOf(items, true);
    expect(mobile.flat()).toEqual(items);
    expect(mobile[0]).toEqual(items.slice(0, 3));
    expect(mobile.length).toBe(n > 3 ? 2 : 1);
    expect(rowsOf(items, false)).toEqual([items]);
  });
  it("mantiene el orden de las obras visibles y coloca las nuevas detrás", () => {
    const works = ["a", "b", "c", "d"].map((entryId) => ({ entryId }));
    expect(ordered(works, ["c", "oculta", "a"]).map((w) => w.entryId)).toEqual(["c", "a", "b", "d"]);
    expect(works[0].entryId).toBe("a");
  });
  it("descarta preferencias dañadas y acepta las opciones apagadas", () => {
    expect(parseDecor("!")).toEqual(defaults);
    expect(parseDecor(null)).toEqual(defaults);
    expect(
      parseDecor(JSON.stringify({ glow: 0, back: 3, petOn: false, plant: 1, order: ["a", null, 3] })),
    ).toEqual({ ...defaults, glow: 0, petOn: false, order: ["a"] });
  });
});
