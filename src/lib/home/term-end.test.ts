import { describe, expect, it } from "vitest";
import { classesEnd, classesOver, mergeClassPeriods } from "./term-end";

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

describe("mergeClassPeriods", () => {
  const old = periods.map((p) => ({ calendar: "2026-2027", ...p }));
  // The rows of data/calendario/2027-2028.json.
  const next = [
    { calendar: "2027-2028", startsOn: "2027-03-08", endsOn: "2027-06-26" },
    { calendar: "2027-2028", startsOn: "2027-08-16", endsOn: "2027-12-04" },
    { calendar: "2027-2028", startsOn: "2028-03-06", endsOn: "2028-04-01" },
  ];

  it("keeps the end of the current term when the next calendar is loaded", () => {
    const merged = mergeClassPeriods([...next, ...old]);
    expect(classesEnd({ year: 2026, half: 2 }, merged)).toBe("2026-12-05");
    expect(classesEnd({ year: 2027, half: 1 }, merged)).toBe("2027-06-26");
    expect(classesEnd({ year: 2027, half: 2 }, merged)).toBe("2027-12-04");
  });

  it("drops the cut-short weeks at the end of the older calendar", () => {
    expect(mergeClassPeriods([...old, ...next]).filter((p) => p.startsOn === "2027-03-08")).toEqual([
      { startsOn: "2027-03-08", endsOn: "2027-06-26" },
    ]);
  });

  it("works with one calendar or none", () => {
    expect(mergeClassPeriods(old)).toEqual(periods);
    expect(mergeClassPeriods([])).toEqual([]);
  });
});
