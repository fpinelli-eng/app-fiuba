// When the classes of a term end, from the academic calendar (pure, tested in term-end.test.ts).
// The Inicio week stops showing the student's courses from the day after: the courses stay in
// user_courses (the pending reviews come from there), only the calendar empties.

/** A "Período de Clases" row of the academic calendar, or its confirmed date. "YYYY-MM-DD". */
export interface ClassPeriod {
  startsOn: string;
  endsOn: string;
}

export const CLASSES_TITLE = "Período de Clases";

/**
 * The last day of classes of a term (year and half: 1 = first half, 2 = second half): the period
 * that starts that year in that half (first half: January to June; second half: July to
 * December). With several (the calendar can split one), the last day of all of them. Null when the
 * calendar does not have it, so the week keeps showing.
 */
export function classesEnd(term: { year: number; half: number }, periods: ClassPeriod[]): string | null {
  const ends = periods
    .filter((p) => {
      const year = Number(p.startsOn.slice(0, 4));
      const month = Number(p.startsOn.slice(5, 7));
      return year === term.year && (term.half === 1 ? month <= 6 : month >= 7);
    })
    .map((p) => p.endsOn)
    .sort();
  return ends.at(-1) ?? null;
}

/** True from the day after the last day of classes (Buenos Aires date, "YYYY-MM-DD"). */
export function classesOver(end: string | null, today: string): boolean {
  return end !== null && today > end;
}
