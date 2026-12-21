import { createClient } from "@/lib/supabase/server";
import { shortTeacherList, surname, titleCase } from "@/lib/plan/format";
import { termLabel } from "@/lib/reviews/mine";
import { careersByCourse, type CareerRef } from "./review-careers";
import { NO_OFFER_SUBJECT } from "./review-subjects";

// Reviews for the admin moderation tab (prototype 13, "Reseñas"). Admins read hidden
// reviews too (RLS). There is never an author here: it lives in review_authors, which
// nobody can read.

export interface ModerationReview {
  id: number;
  stars: number;
  comment: string | null;
  pinned: boolean;
  hidden: boolean;
  /** "2C 2026" */
  term: string;
  createdAt: string;
  /** "Álgebra Lineal" */
  subject: string;
  /** "Curso 2" */
  course: string;
  /** "Vargas, Torlasco" */
  teachers: string;
  /** Careers whose plans have the subject (ids, e.g. ["industrial", "quimica"]); empty when unknown. */
  careers: string[];
}

type OfferingRow = {
  course_id: number;
  term_id: string;
  siu_subject_name: string;
  label: string;
  teachers: { nombre: string }[] | null;
};

// Codes of a function that is not in the database yet (Vercel previews share the production
// database, so the page works before admin_review_careers() is migrated, without careers).
const NOT_YET = new Set(["42P01", "42883", "PGRST205", "PGRST202"]);

/**
 * The newest reviews (up to 500), with the subject and teachers of their course and the careers
 * of its subject. Never the author: admin_review_careers() returns only course and career ids.
 */
export async function getModerationReviews(careerList: CareerRef[]): Promise<ModerationReview[]> {
  const supabase = await createClient();
  const [reviews, careerRows] = await Promise.all([
    supabase
      .from("reviews")
      .select("id, course_id, term_id, stars, comment, pinned, hidden_at, created_at")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(500),
    supabase.rpc("admin_review_careers"),
  ]);
  if (reviews.error) throw new Error(`reviews: ${reviews.error.message}`);
  if (careerRows.error && !NOT_YET.has(careerRows.error.code)) {
    throw new Error(`admin_review_careers: ${careerRows.error.message}`);
  }
  const careersOf = careersByCourse(
    careerRows.error ? [] : (careerRows.data as { course_id: number; career_id: string }[]),
    careerList,
  );

  const courseIds = [...new Set(reviews.data.map((r) => r.course_id as number))];
  const offerings = courseIds.length
    ? await supabase
        .from("offerings")
        .select("course_id, term_id, siu_subject_name, label, teachers")
        .in("course_id", courseIds)
        .order("term_id", { ascending: false })
    : { data: [] as OfferingRow[], error: null };
  if (offerings.error) throw new Error(`offerings: ${offerings.error.message}`);

  // The most recent offering of each course names it.
  const courseOf = new Map<number, OfferingRow>();
  for (const o of offerings.data as OfferingRow[]) if (!courseOf.has(o.course_id)) courseOf.set(o.course_id, o);

  return reviews.data.map((r) => {
    const o = courseOf.get(r.course_id as number);
    return {
      id: r.id as number,
      stars: r.stars as number,
      comment: (r.comment as string | null) ?? null,
      pinned: r.pinned === true,
      hidden: r.hidden_at !== null,
      term: termLabel(r.term_id as string),
      createdAt: r.created_at as string,
      subject: o ? titleCase(o.siu_subject_name) : NO_OFFER_SUBJECT,
      course: o ? o.label.split(" · ")[0] : "",
      teachers: o ? shortTeacherList((o.teachers ?? []).map((t) => surname(t.nombre, []))) : "",
      careers: careersOf.get(r.course_id as number) ?? [],
    };
  });
}
