import { createClient } from "@/lib/supabase/server";
import { shortTeacherList, surname, titleCase } from "@/lib/plan/format";
import { termLabel } from "@/lib/reviews/mine";
import { courseScores } from "@/lib/reviews/catalog";
import {
  buildSummaryExport,
  type CourseInfo,
  type ExportComment,
  type ExportCourse,
} from "@/lib/reviews/ai-summary";

// Administración → Reseñas → Resúmenes con IA (server only). Admins read every review (RLS), so hidden ones are
// filtered here: a summary only reads what students can see. Never review ids or authors.

const PAGE = 1000; // the API returns at most 1000 rows per request

async function allRows<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await fetchPage(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

type OfferingRow = {
  course_id: number;
  term_id: string;
  siu_subject_name: string;
  label: string;
  teachers: { nombre: string }[] | null;
};

/** The file for the Claude session: courses with enough visible comments. */
export async function getSummaryExport(): Promise<ExportCourse[]> {
  const supabase = await createClient();
  const [reviews, historical, current] = await Promise.all([
    allRows<{
      course_id: number;
      stars: number;
      comment: string;
      term_id: string;
      created_at: string;
    }>((from, to) =>
      supabase
        .from("reviews")
        .select("course_id, stars, comment, term_id, created_at")
        .is("hidden_at", null)
        .not("comment", "is", null)
        .order("id")
        .range(from, to),
    ),
    allRows<{
      id: number;
      course_id: number;
      stars: number;
      comment: string;
      term_label: string;
      year: number;
    }>((from, to) =>
      supabase
        .from("historical_reviews")
        .select("id, course_id, stars, comment, term_label, year")
        .is("hidden_at", null)
        .not("comment", "is", null)
        .order("id")
        .range(from, to),
    ),
    supabase.from("course_ai_summaries").select("course_id, review_count"),
  ]);

  const comments: ExportComment[] = [
    ...reviews.map((r) => ({
      courseId: r.course_id,
      stars: r.stars,
      text: r.comment,
      when: termLabel(r.term_id),
      source: "app" as const,
      sortKey: `${r.term_id}|${r.created_at}`,
    })),
    ...historical.map((r) => ({
      courseId: r.course_id,
      stars: r.stars,
      text: r.comment,
      when: r.term_label,
      source: "dolly" as const,
      sortKey: `${r.year}|${r.term_label}|${String(r.id).padStart(9, "0")}`,
    })),
  ];

  const courseIds = [...new Set(comments.map((c) => c.courseId))];
  const info = new Map<number, CourseInfo>();
  if (courseIds.length) {
    const [offerings, scores] = await Promise.all([
      allRows<OfferingRow>((from, to) =>
        supabase
          .from("offerings")
          .select("course_id, term_id, siu_subject_name, label, teachers")
          .in("course_id", courseIds)
          .eq("visible", true)
          .order("term_id", { ascending: false })
          .order("id")
          .range(from, to),
      ),
      courseScores(courseIds),
    ]);
    // The newest visible offering names the course (the same course keeps its id across terms).
    for (const o of offerings) {
      if (info.has(o.course_id)) continue;
      const score = scores.get(o.course_id)?.score ?? null;
      info.set(o.course_id, {
        subject: titleCase(o.siu_subject_name),
        course: o.label.split(" · ")[0],
        teachers: shortTeacherList(
          (o.teachers ?? []).map((t) => surname(t.nombre, [])),
        ),
        stars: score
          ? {
              average: Math.round(score.average * 100) / 100,
              count: score.count,
            }
          : null,
      });
    }
  }

  const currentCounts = new Map<number, number>(
    current.error
      ? []
      : (current.data as { course_id: number; review_count: number }[]).map(
          (r) => [r.course_id, r.review_count],
        ),
  );
  return buildSummaryExport(comments, info, currentCounts);
}

export interface SummaryStatus {
  /** Summaries uploaded. */
  count: number;
  /** Newest upload, "2027-02-10". */
  lastOn: string | null;
  /** The table is not in the database yet (Vercel previews before the migration). */
  missing: boolean;
}

export async function getSummaryStatus(): Promise<SummaryStatus> {
  const supabase = await createClient();
  const { data, error, count } = await supabase
    .from("course_ai_summaries")
    .select("generated_on", { count: "exact" })
    .order("generated_on", { ascending: false })
    .limit(1);
  if (error) return { count: 0, lastOn: null, missing: true };
  return {
    count: count ?? 0,
    lastOn: (data[0]?.generated_on as string | undefined) ?? null,
    missing: false,
  };
}
