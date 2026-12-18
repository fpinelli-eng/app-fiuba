import { createClient } from "@/lib/supabase/server";
import { getCurrentTermRow, getSharedPlan } from "@/lib/cache/catalog";
import { normalizeText, type Subject } from "@/lib/map/model";
import { titleCase } from "@/lib/plan/format";
import { campusQuery, withCampus } from "@/lib/campus/infer";
import { getClassPeriods } from "@/lib/news/data";
import { buenosAiresDate } from "@/lib/news/model";
import { classesEnd, classesOver } from "./term-end";

// The student's courses of the current term, for the home calendar (prototype 04-inicio).
// They come from user_courses, which "Confirmar mi cursada" fills in the Plan.

export type Campus = "PC" | "LH" | "CU";

export interface HomeBlock {
  /** 1 = Monday … 7 = Sunday */
  weekday: number;
  /** Minutes from midnight. */
  start: number;
  end: number;
  campus: Campus | null;
  virtual: boolean;
  async: boolean;
}

export interface HomeCourse {
  offeringId: number;
  subject: string;
  credits: number;
  /** "C02" or "C01 A" */
  code: string;
  blocks: HomeBlock[];
}

export interface HomeCourses {
  /** "2C 2026" */
  term: string;
  courses: HomeCourse[];
  /** The classes of the term are over (academic calendar): no courses, whatever the student confirmed. */
  ended?: boolean;
}

type Row = {
  offerings: {
    id: number;
    term_id: string;
    siu_subject_code: string;
    siu_subject_name: string;
    course_number: string | null;
    practice: string | null;
    label: string;
    visible: boolean;
    plan_id: string;
    teachers: { nombre: string }[] | null;
    offering_blocks: {
      weekday: number;
      starts_at: number;
      ends_at: number;
      room: string | null;
      campus: string | null;
      is_async: boolean;
    }[];
  } | null;
};

const CAMPUS = new Set(["PC", "LH", "CU"]);

/**
 * null when there is no current term or the student did not enroll in anything this term. Once
 * the classes of the term are over (academic calendar), no courses and ended: true, without
 * reading the student's courses (they stay saved: the pending reviews come from them).
 */
export async function getHomeCourses(userId: string, planId: string, subjects: Subject[]): Promise<HomeCourses | null> {
  // Term, SIU codes and the calendar come from the shared cache (src/lib/cache/); the student's courses do not.
  const [term, plan, periods] = await Promise.all([getCurrentTermRow(), getSharedPlan(planId), getClassPeriods()]);
  if (!term) return null;
  const label = `${term.half}C ${term.year}`;
  if (classesOver(classesEnd(term, periods), buenosAiresDate())) return { term: label, courses: [], ended: true };

  const supabase = await createClient();
  const taken = await supabase
    .from("user_courses")
    .select(
      "offerings!inner(id, term_id, plan_id, siu_subject_code, siu_subject_name, course_number, practice, label, teachers, visible, offering_blocks(weekday, starts_at, ends_at, room, campus, is_async))",
    )
    .eq("user_id", userId)
    .eq("offerings.term_id", term.id);
  if (taken.error) throw new Error(`user_courses: ${taken.error.message}`);

  const byId = new Map(subjects.map((s) => [s.id, s]));
  const byCode = new Map(plan.siuCodes.map((c) => [c.siu_code, byId.get(c.subject_id)]));
  const byName = new Map(subjects.map((s) => [normalizeText(s.name), s]));

  const courses = (taken.data as unknown as Row[])
    .map((r) => r.offerings)
    // A course an admin removed is not shown, like everywhere else for students.
    .filter((o): o is NonNullable<Row["offerings"]> => !!o && o.visible)
    .map((o) => {
      const subject = byCode.get(o.siu_subject_code) ?? byName.get(normalizeText(o.siu_subject_name));
      const number = o.course_number ? `C${o.course_number}` : o.label.split(" · ")[0];
      return {
        offeringId: o.id,
        subject: subject?.name ?? titleCase(o.siu_subject_name),
        credits: subject?.credits ?? 0,
        code: o.practice ? `${number} ${o.practice}` : number,
        blocks: withCampus(
          o.offering_blocks.map((b) => ({
            weekday: b.weekday,
            start: b.starts_at,
            end: b.ends_at,
            campus: b.campus && CAMPUS.has(b.campus) ? (b.campus as Campus) : null,
            virtual: b.room !== null && /virtual|remot/i.test(b.room),
            async: b.is_async === true,
            room: b.room,
          })),
          campusQuery(o.plan_id, o),
        ).map((b) => ({ weekday: b.weekday, start: b.start, end: b.end, campus: b.campus, virtual: b.virtual, async: b.async })),
      };
    })
    .sort((a, b) => a.subject.localeCompare(b.subject, "es"));

  if (!courses.length) return null;
  return { term: label, courses };
}
