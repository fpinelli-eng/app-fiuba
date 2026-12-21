// AI summaries of a course's reviews (pure logic, no database: client and server).
//
// The circuit (docs/RESUMENES.md): Administración → Reseñas → Resúmenes con IA downloads the visible comments of
// each course with enough of them (buildSummaryExport), a Claude session writes the summaries in
// the format below, and the same page uploads them (parseSummaryUpload) into course_ai_summaries.
// Never an author: the export has course, stars, text and term, and nothing else.

/** What the course page shows. */
export interface CourseAiSummary {
  summary: string;
  positives: string[];
  negatives: string[];
  /** How many comments the summary read. */
  reviewCount: number;
  /** "2027-02-10" */
  generatedOn: string;
}

/** A course is summarized only with at least this many comments (app + Dolly). */
export const MIN_COMMENTS = 5;
/** The newest Dolly opinions sent per course (older ones add little and weigh a lot). */
export const MAX_DOLLY_PER_COURSE = 40;

export const LIMITS = { summary: [20, 600], item: [3, 160], items: 5 } as const;

export interface ExportComment {
  courseId: number;
  stars: number;
  text: string;
  /** "2C 2026" */
  when: string;
  source: "app" | "dolly";
  /** For ordering: "2026-2C" for the app, "2019-2C"-like for Dolly (year + term label). */
  sortKey: string;
}

export interface ExportCourse {
  course_id: number;
  subject: string;
  course: string;
  teachers: string;
  /** Average and count of all the stars (also reviews without comment). */
  stars: { average: number; count: number } | null;
  /** Comments the current summary read, if there is one (skip the course if nothing changed). */
  current_summary_comments: number | null;
  comments: {
    stars: number;
    text: string;
    when: string;
    source: "app" | "dolly";
  }[];
}

export interface CourseInfo {
  subject: string;
  course: string;
  teachers: string;
  stars: { average: number; count: number } | null;
}

/**
 * The courses to summarize: those with at least MIN_COMMENTS comments, newest first in each, with
 * at most MAX_DOLLY_PER_COURSE Dolly opinions. Courses without info (no visible offering) are left
 * out: the page could not show them anyway.
 */
export function buildSummaryExport(
  comments: ExportComment[],
  info: Map<number, CourseInfo>,
  current: Map<number, number>,
): ExportCourse[] {
  const byCourse = new Map<number, ExportComment[]>();
  for (const c of comments) {
    const text = c.text.trim();
    if (!text) continue;
    const list = byCourse.get(c.courseId) ?? [];
    list.push({ ...c, text });
    byCourse.set(c.courseId, list);
  }
  const out: ExportCourse[] = [];
  for (const [courseId, list] of byCourse) {
    const course = info.get(courseId);
    if (!course) continue;
    const newest = [...list].sort((a, b) => b.sortKey.localeCompare(a.sortKey));
    const app = newest.filter((c) => c.source === "app");
    const dolly = newest
      .filter((c) => c.source === "dolly")
      .slice(0, MAX_DOLLY_PER_COURSE);
    const kept = [...app, ...dolly];
    if (kept.length < MIN_COMMENTS) continue;
    out.push({
      course_id: courseId,
      subject: course.subject,
      course: course.course,
      teachers: course.teachers,
      stars: course.stars,
      current_summary_comments: current.get(courseId) ?? null,
      comments: kept.map((c) => ({
        stars: c.stars,
        text: c.text,
        when: c.when,
        source: c.source,
      })),
    });
  }
  return out.sort(
    (a, b) =>
      a.subject.localeCompare(b.subject, "es") ||
      a.course.localeCompare(b.course, "es") ||
      a.course_id - b.course_id,
  );
}

export interface UploadRow {
  courseId: number;
  summary: string;
  positives: string[];
  negatives: string[];
  reviewCount: number;
}

export type UploadResult =
  { ok: true; rows: UploadRow[] } | { ok: false; error: string };

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

function list(value: unknown, what: string, where: string): string[] | string {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value))
    return `${where}: "${what}" tiene que ser una lista.`;
  if (value.length > LIMITS.items)
    return `${where}: "${what}" tiene más de ${LIMITS.items} puntos.`;
  const items: string[] = [];
  for (const v of value) {
    if (typeof v !== "string")
      return `${where}: "${what}" tiene un punto que no es texto.`;
    const t = clean(v);
    if (t.length < LIMITS.item[0] || t.length > LIMITS.item[1]) {
      return `${where}: cada punto de "${what}" tiene que tener entre ${LIMITS.item[0]} y ${LIMITS.item[1]} caracteres.`;
    }
    items.push(t);
  }
  return items;
}

/**
 * Reads the file the Claude session returns: {"summaries": [{course_id, summary, positives,
 * negatives, review_count}]} (or the bare list). All or nothing: one bad row rejects the upload,
 * with a message that says which one.
 */
export function parseSummaryUpload(text: string): UploadResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "El archivo no es un JSON válido." };
  }
  const items = Array.isArray(data)
    ? data
    : (data as { summaries?: unknown } | null)?.summaries;
  if (!Array.isArray(items) || items.length === 0)
    return { ok: false, error: 'No encontramos la lista "summaries".' };
  if (items.length > 2000)
    return { ok: false, error: "Son demasiados resúmenes para una carga." };

  const rows: UploadRow[] = [];
  const seen = new Set<number>();
  for (const [i, raw] of items.entries()) {
    const where = `Resumen ${i + 1}`;
    if (!raw || typeof raw !== "object")
      return { ok: false, error: `${where}: no es un objeto.` };
    const r = raw as Record<string, unknown>;
    const courseId = r.course_id;
    if (
      typeof courseId !== "number" ||
      !Number.isInteger(courseId) ||
      courseId <= 0
    )
      return { ok: false, error: `${where}: falta "course_id".` };
    if (seen.has(courseId))
      return {
        ok: false,
        error: `${where}: el curso ${courseId} está repetido.`,
      };
    seen.add(courseId);
    if (typeof r.summary !== "string")
      return {
        ok: false,
        error: `${where} (curso ${courseId}): falta "summary".`,
      };
    const summary = clean(r.summary);
    if (
      summary.length < LIMITS.summary[0] ||
      summary.length > LIMITS.summary[1]
    ) {
      return {
        ok: false,
        error: `${where} (curso ${courseId}): "summary" tiene que tener entre ${LIMITS.summary[0]} y ${LIMITS.summary[1]} caracteres.`,
      };
    }
    const positives = list(
      r.positives,
      "positives",
      `${where} (curso ${courseId})`,
    );
    if (typeof positives === "string") return { ok: false, error: positives };
    const negatives = list(
      r.negatives,
      "negatives",
      `${where} (curso ${courseId})`,
    );
    if (typeof negatives === "string") return { ok: false, error: negatives };
    const reviewCount = r.review_count;
    if (
      typeof reviewCount !== "number" ||
      !Number.isInteger(reviewCount) ||
      reviewCount <= 0
    ) {
      return {
        ok: false,
        error: `${where} (curso ${courseId}): falta "review_count".`,
      };
    }
    rows.push({ courseId, summary, positives, negatives, reviewCount });
  }
  return { ok: true, rows };
}

/** "Hecho con IA a partir de 23 comentarios · febrero 2027" */
export function summaryCredit(
  s: Pick<CourseAiSummary, "reviewCount" | "generatedOn">,
): string {
  const [y, m] = s.generatedOn.split("-").map(Number);
  const month = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("es-AR", {
    month: "long",
    timeZone: "UTC",
  });
  return `Hecho con IA a partir de ${s.reviewCount} ${s.reviewCount === 1 ? "comentario" : "comentarios"} · ${month} ${y}`;
}
