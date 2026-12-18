import { describe, expect, it } from "vitest";
import { classesEnd, classesOver } from "./term-end";

// The "Período de Clases" rows of data/calendario/2026-2027.json.
const periods = [
  { startsOn: "2026-03-09", endsOn: "2026-06-27" },
  { startsOn: "2026-08-17", endsOn: "2026-12-05" },
  { startsOn: "2027-03-08", endsOn: "2027-04-03" },
];

describe("classesEnd", () => {
  it("finds the period of each half", () => {
    expect(classesEnd({ year: 2026, half: 2 }, periods)).toBe("2026-12-05");
    expect(classesEnd({ year: 2026, half: 1 }, periods)).toBe("2026-06-27");
    expect(classesEnd({ year: 2027, half: 1 }, periods)).toBe("2027-04-03");
  });

  it("is null when the calendar does not cover the term", () => {
    expect(classesEnd({ year: 2027, half: 2 }, periods)).toBeNull();
    expect(classesEnd({ year: 2026, half: 2 }, [])).toBeNull();
  });

  it("takes the last day when the period comes in pieces (a confirmed date, a split row)", () => {
    expect(classesEnd({ year: 2026, half: 2 }, [...periods, { startsOn: "2026-08-17", endsOn: "2026-12-12" }])).toBe("2026-12-12");
  });
});

describe("classesOver", () => {
  it("from the day after the last day of classes", () => {
    expect(classesOver("2026-12-05", "2026-12-05")).toBe(false);
    expect(classesOver("2026-12-05", "2026-12-06")).toBe(true);
    expect(classesOver("2026-12-05", "2026-11-30")).toBe(false);
  });

  it("never without an end date", () => {
    expect(classesOver(null, "2027-01-10")).toBe(false);
  });
});
