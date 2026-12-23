import { describe, expect, it } from "vitest";
import {
  buildSummaryExport,
  MAX_DOLLY_PER_COURSE,
  parseSummaryUpload,
  summaryCredit,
  type CourseInfo,
  type ExportComment,
} from "./ai-summary";

const info = (subject: string, course = "Curso 1"): CourseInfo => ({
  subject,
  course,
  teachers: "Pérez",
  stars: { average: 4, count: 10 },
});

const app = (courseId: number, n: number, term = "2026-2C"): ExportComment[] =>
  Array.from({ length: n }, (_, i) => ({
    courseId,
    stars: 4,
    text: `comentario ${i}`,
    when: "2C 2026",
    source: "app" as const,
    sortKey: `${term}-${i}`,
  }));

const dolly = (courseId: number, n: number): ExportComment[] =>
  Array.from({ length: n }, (_, i) => ({
    courseId,
    stars: 3,
    text: `opinión ${i}`,
    when: "1C 2019",
    source: "dolly" as const,
    sortKey: `${2000 + (i % 20)}-${String(i).padStart(3, "0")}`,
  }));

describe("buildSummaryExport", () => {
  it("keeps only courses with enough comments", () => {
    const courses = buildSummaryExport(
      [...app(1, 5), ...app(2, 4)],
      new Map([
        [1, info("Física")],
        [2, info("Química")],
      ]),
      new Map(),
    );
    expect(courses.map((c) => c.course_id)).toEqual([1]);
    expect(courses[0].comments).toHaveLength(5);
  });

  it("counts Dolly opinions toward the minimum but caps them", () => {
    const courses = buildSummaryExport(
      [...app(1, 2), ...dolly(1, 60)],
      new Map([[1, info("Física")]]),
      new Map(),
    );
    expect(
      courses[0].comments.filter((c) => c.source === "dolly"),
    ).toHaveLength(MAX_DOLLY_PER_COURSE);
    expect(courses[0].comments.filter((c) => c.source === "app")).toHaveLength(
      2,
    );
  });

  it("puts app comments first, newest first, and drops empty ones", () => {
    const comments = [
      ...app(1, 3, "2026-1C"),
      ...app(1, 3, "2026-2C"),
      { ...app(1, 1)[0], text: "   " },
      ...dolly(1, 2),
    ];
    const [course] = buildSummaryExport(
      comments,
      new Map([[1, info("Física")]]),
      new Map([[1, 4]]),
    );
    expect(course.comments).toHaveLength(8);
    expect(course.comments[0].source).toBe("app");
    expect(course.comments.slice(0, 6).every((c) => c.source === "app")).toBe(
      true,
    );
    expect(course.current_summary_comments).toBe(4);
  });

  it("leaves out courses without info and sorts by subject", () => {
    const courses = buildSummaryExport(
      [...app(1, 5), ...app(2, 5), ...app(3, 5)],
      new Map([
        [1, info("Química")],
        [2, info("Álgebra")],
      ]),
      new Map(),
    );
    expect(courses.map((c) => c.course_id)).toEqual([2, 1]);
  });

  it("never carries anything but stars, text, term and source per comment", () => {
    const [course] = buildSummaryExport(
      app(1, 5),
      new Map([[1, info("Física")]]),
      new Map(),
    );
    expect(Object.keys(course.comments[0]).sort()).toEqual([
      "source",
      "stars",
      "text",
      "when",
    ]);
  });
});

describe("parseSummaryUpload", () => {
  const good = {
    course_id: 7,
    summary: "Curso exigente pero muy bien organizado.",
    positives: ["Clases claras", "Buen material"],
    negatives: ["Parciales largos"],
    review_count: 12,
  };

  it("reads the object and the bare list", () => {
    const a = parseSummaryUpload(JSON.stringify({ summaries: [good] }));
    const b = parseSummaryUpload(JSON.stringify([good]));
    expect(a).toEqual(b);
    expect(a.ok && a.rows[0]).toEqual({
      courseId: 7,
      summary: good.summary,
      positives: good.positives,
      negatives: good.negatives,
      reviewCount: 12,
    });
  });

  it("cleans spaces and accepts missing lists", () => {
    const r = parseSummaryUpload(
      JSON.stringify([
        {
          ...good,
          summary: "  Curso   exigente\npero claro y ordenado.  ",
          positives: undefined,
          negatives: null,
        },
      ]),
    );
    expect(r.ok && r.rows[0]).toMatchObject({
      summary: "Curso exigente pero claro y ordenado.",
      positives: [],
      negatives: [],
    });
  });

  it("rejects bad files with a useful message", () => {
    expect(parseSummaryUpload("no es json")).toEqual({
      ok: false,
      error: "El archivo no es un JSON válido.",
    });
    expect(parseSummaryUpload("{}").ok).toBe(false);
    const bad = (row: object) => {
      const r = parseSummaryUpload(JSON.stringify([good, row]));
      return r.ok ? "" : r.error;
    };
    expect(bad({ ...good, course_id: 8, summary: "corto" })).toMatch(
      /Resumen 2 \(curso 8\).*summary/,
    );
    expect(bad({ ...good })).toMatch(/repetido/);
    expect(
      bad({
        ...good,
        course_id: 8,
        positives: ["a", "b", "c", "d", "e", "f"].map((x) => x.repeat(4)),
      }),
    ).toMatch(/más de 5/);
    expect(
      bad({ ...good, course_id: 8, negatives: ["x".repeat(200)] }),
    ).toMatch(/entre 3 y 160/);
    expect(bad({ ...good, course_id: 8, review_count: 0 })).toMatch(
      /review_count/,
    );
    expect(bad({ ...good, course_id: "8" })).toMatch(/course_id/);
  });
});

describe("summaryCredit", () => {
  it("says how many comments and when", () => {
    expect(summaryCredit({ reviewCount: 23, generatedOn: "2027-02-10" })).toBe(
      "Hecho con IA a partir de 23 comentarios · febrero 2027",
    );
    expect(summaryCredit({ reviewCount: 1, generatedOn: "2026-12-21" })).toBe(
      "Hecho con IA a partir de 1 comentario · diciembre 2026",
    );
  });
});
