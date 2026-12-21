// Administración → Reseñas, agrupadas por materia en paneles desplegables. Pure helpers over
// the reviews already loaded (no queries): one group per subject, in alphabetical order, with
// the reviews whose course has no offering ("Curso sin oferta") together at the end.

/** Subject of a review whose course has no offering. */
export const NO_OFFER_SUBJECT = "Curso sin oferta";

export interface SubjectGroup<T> {
  /** Stable id for the panel (aria-controls, open state). */
  key: string;
  /** "Álgebra Lineal" */
  subject: string;
  /** The group's reviews, in the order they came (newest first). */
  reviews: T[];
  /** Average stars of `reviews`, rounded to one decimal; null when there are none. */
  average: number | null;
  /** Reviews pinned and not hidden. */
  pinned: number;
  hidden: number;
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

/** "Álgebra Lineal" → "algebra-lineal"; the same subject spelled with other accents or case shares a key. */
export function subjectKey(subject: string): string {
  return plain(subject).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "materia";
}

/** Average of the stars, to one decimal (4.25 → 4.3); null for an empty list. */
export function averageStars(reviews: { stars: number }[]): number | null {
  if (reviews.length === 0) return null;
  const sum = reviews.reduce((s, r) => s + r.stars, 0);
  return Math.round((sum / reviews.length) * 10) / 10;
}

/**
 * Reviews grouped by subject, alphabetically (Spanish order, ignoring accents and case), with
 * "Curso sin oferta" last. Subjects without reviews don't appear.
 */
export function groupReviewsBySubject<T extends { subject: string; stars: number; pinned: boolean; hidden: boolean }>(
  reviews: T[],
): SubjectGroup<T>[] {
  const byKey = new Map<string, { subject: string; reviews: T[] }>();
  for (const r of reviews) {
    const key = r.subject === NO_OFFER_SUBJECT ? "sin-oferta" : subjectKey(r.subject);
    const group = byKey.get(key);
    if (group) group.reviews.push(r);
    else byKey.set(key, { subject: r.subject, reviews: [r] });
  }
  const groups = [...byKey].map(([key, g]) => ({
    key,
    subject: g.subject,
    reviews: g.reviews,
    average: averageStars(g.reviews),
    pinned: g.reviews.filter((r) => r.pinned && !r.hidden).length,
    hidden: g.reviews.filter((r) => r.hidden).length,
  }));
  const last = (g: SubjectGroup<T>) => (g.key === "sin-oferta" ? 1 : 0);
  return groups.sort(
    (a, b) => last(a) - last(b) || a.subject.localeCompare(b.subject, "es", { sensitivity: "base" }),
  );
}
