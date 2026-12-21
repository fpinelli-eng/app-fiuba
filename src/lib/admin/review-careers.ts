// Administración → Reseñas, filtro por carrera. Pure helpers: the careers of each course come
// from admin_review_careers() (one row per course and career), and a review of a subject that
// several careers share counts for each of them.

export interface CareerRef {
  /** "industrial", as in the URL (?carrera=industrial) */
  id: string;
  /** "Ingeniería Industrial" */
  name: string;
}

/** "Ingeniería en Energía Eléctrica" → "Energía Eléctrica"; short enough for a chip. */
export function careerLabel(name: string): string {
  const short = name.replace(/^Ingenier[ií]a (en )?/i, "").replace(/^Licenciatura en An[aá]lisis de /i, "");
  return short.charAt(0).toUpperCase() + short.slice(1);
}

/** Rows of admin_review_careers() → career ids of each course, in the order of `careers`. */
export function careersByCourse(
  rows: { course_id: number | string; career_id: string }[],
  careers: CareerRef[],
): Map<number, string[]> {
  const order = new Map(careers.map((c, i) => [c.id, i]));
  const out = new Map<number, string[]>();
  for (const r of rows) {
    const id = Number(r.course_id);
    const list = out.get(id) ?? [];
    if (!list.includes(r.career_id)) list.push(r.career_id);
    out.set(id, list);
  }
  const rank = (c: string) => order.get(c) ?? Number.MAX_SAFE_INTEGER;
  for (const list of out.values()) list.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return out;
}

/** The career in the URL, if it is one of the careers; otherwise null ("Todas"). */
export function parseCareer(value: string | string[] | undefined, careers: CareerRef[]): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  return v && careers.some((c) => c.id === v) ? v : null;
}

/** Reviews of the career; with null ("Todas") every review, once. */
export function filterByCareer<T extends { careers: string[] }>(reviews: T[], career: string | null): T[] {
  return career ? reviews.filter((r) => r.careers.includes(career)) : reviews;
}

/**
 * How many reviews each career has (a shared subject counts for every career), plus the total
 * of "Todas", where each review counts once. Careers without reviews are left at 0.
 */
export function careerCounts<T extends { careers: string[] }>(
  reviews: T[],
  careers: CareerRef[],
): { all: number; byCareer: Map<string, number> } {
  const byCareer = new Map(careers.map((c) => [c.id, 0]));
  for (const r of reviews) for (const c of r.careers) if (byCareer.has(c)) byCareer.set(c, byCareer.get(c)! + 1);
  return { all: reviews.length, byCareer };
}
