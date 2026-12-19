import { createClient } from "@/lib/supabase/server";
import { getMapData } from "@/lib/map/data";
import { CareerMap, normalizeText, progressFrom, type SubjectKind } from "@/lib/map/model";
import { campusQuery, withCampus, type CampusCode } from "@/lib/campus/infer";
import { offerScores } from "@/lib/reviews/catalog";
import { getCurrentTermRow, getSharedPlan, getTermOffer } from "@/lib/cache/catalog";
import type { Campus } from "@/lib/siu/parser";
import { getMySubmission } from "@/lib/offer/data";
import type { MySubmission } from "@/lib/offer/submission";
import { fromRow, type ActivityRow, type PlanActivity } from "./activities";
import { shortTeacherList, surname } from "./format";
import { eligibilityOf, type Eligibility } from "./offer";
import type { ClassBlock, CourseOption, WeekDay } from "./options";
import { getClassPeriods } from "@/lib/news/data";
import { buenosAiresDate } from "@/lib/news/model";
import { classesEnd, classesOver } from "@/lib/home/term-end";

// Data of the semester plan (prototype 07-plan): this term's whole offer for the student's plan,
// each subject marked with whether they can take it, with review scores and the saved
// "Opción A / B". Server only.

export type SubjectGroup = "obligatorias" | "electivas" | "otras";
export type OptionKey = "A" | "B";
export type Entry = { subject: string; course: string };

export interface Score {
  average: number;
  count: number;
}

export interface PlanCourse extends CourseOption {
  /** "Vargas, Torlasco, Jalife" */
  teacherList: string;
  score: Score | null;
}

export interface PlanSubject {
  /** Subject id in the plan, as text. */
  code: string;
  name: string;
  credits: number | null;
  group: SubjectGroup;
  /** "ok" for what the map lets the student take; the rest only shows in "Toda la oferta". */
  eligibility: Eligibility;
  courses: PlanCourse[];
}

export interface PlanData {
  /** "2C 2026"; null when no term is open yet. */
  term: string | null;
  career: string;
  subjects: PlanSubject[];
  saved: Record<OptionKey, Entry[]>;
  /** Courses of this term the student confirmed ("Confirmar mi cursada"). */
  enrolled: string[];
  /**
   * The student's own activities this term (ayudantías, trabajo), shared by Opción A and B.
   * null while the table does not exist (Vercel previews use the production database): the
   * Plan works and hides "Agregar actividad".
   */
  activities: PlanActivity[] | null;
  /**
   * The plan has no offer this term: the student can send it from the SIU. With their latest
   * submission, if any. Absent when there is an offer or no term.
   */
  noOffer?: { submission: MySubmission | null };
  /**
   * The term's classes are over (academic calendar): the Plan still shows the offer, to look at
   * and play with, but the cursada can no longer be confirmed (it would open its reviews and
   * lock the Plan right away).
   */
  ended?: boolean;
}

const DAYS: WeekDay[] = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const CAMPUS: Record<string, Campus> = { PC: "Paseo Colón", LH: "Las Heras", CU: "Ciudad Universitaria" };

const GROUP_OF: Partial<Record<SubjectKind, SubjectGroup>> = {
  required: "obligatorias",
  final_project: "obligatorias",
  final_option: "obligatorias",
  elective: "electivas",
  orientation: "electivas",
};

type OfferingRow = {
  id: number;
  course_id: number;
  siu_subject_code: string;
  siu_subject_name: string;
  course_number: string | null;
  practice: string | null;
  label: string;
  modality: string | null;
  teachers: { nombre: string; rol: string }[] | null;
  quota: number | null;
  enrolled: number | null;
  offering_blocks: {
    weekday: number;
    starts_at: number;
    ends_at: number;
    class_type: string | null;
    room: string | null;
    campus: string | null;
    is_async: boolean;
  }[];
};

const empty = (term: string | null, career: string): PlanData => ({
  term,
  career,
  subjects: [],
  saved: { A: [], B: [] },
  enrolled: [],
  activities: null,
});

// Undefined table, column or function: the migration 20261119130000_plan_actividades is not applied
// yet (Vercel previews use the production database, which only gets it when the branch is merged).
export const ACTIVITIES_NOT_YET = new Set(["42P01", "PGRST205", "42703", "PGRST204", "42883", "PGRST202"]);

/** The student's activities of a term (RLS: only their own); null if the table is not there yet. */
export async function getMyActivities(userId: string, termId: string): Promise<PlanActivity[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("plan_activities")
    .select("id, name, place, color, blocks")
    .eq("user_id", userId)
    .eq("term_id", termId)
    .order("created_at");
  if (error) {
    if (ACTIVITIES_NOT_YET.has(error.code)) return null;
    throw new Error(`plan_activities: ${error.message}`);
  }
  return (data as ActivityRow[]).map(fromRow);
}

export async function getPlanData(userId: string, planId: string): Promise<PlanData> {
  const supabase = await createClient();
  // The plan, the term, the offer and the scores come from the shared cache (src/lib/cache/);
  // choices, courses taken and activities are the student's.
  const [map, plan, termRow, periods] = await Promise.all([
    getMapData(userId, planId),
    getSharedPlan(planId),
    getCurrentTermRow(),
    getClassPeriods(),
  ]);
  const career = `${map.careerName.replace(/^Ingeniería /, "Ing. ")} · Plan ${map.year}`;
  if (!termRow) return empty(null, career);
  const term = { id: termRow.id, label: `${termRow.half}C ${termRow.year}` };
  const ended = classesOver(classesEnd(termRow, periods), buenosAiresDate());

  const careerMap = new CareerMap(map.subjects, map.requirements);
  const progress = progressFrom(map.progress);
  const credits = careerMap.approvedCredits(progress);

  // Only visible offerings (admins could read hidden ones too: the plan never shows them).
  const rows: OfferingRow[] = await getTermOffer(term.id, planId);
  if (rows.length === 0) return { ...empty(term.label, career), noOffer: { submission: await getMySubmission(userId, term.id, planId) } };

  const byCode = new Map(plan.siuCodes.map((c) => [c.siu_code, c.subject_id]));
  const byName = new Map(map.subjects.map((s) => [normalizeText(s.name), s.id]));
  const subjectOf = (o: OfferingRow) => byCode.get(o.siu_subject_code) ?? byName.get(normalizeText(o.siu_subject_name));

  const ids = rows.map((o) => o.id);
  const [scoreOf, choices, taken, activities] = await Promise.all([
    offerScores(term.id, planId), // app reviews and Dolly opinions
    supabase.from("plan_choices").select("option, offering_id").eq("user_id", userId).in("offering_id", ids),
    supabase.from("user_courses").select("offering_id").eq("user_id", userId).in("offering_id", ids),
    getMyActivities(userId, term.id),
  ]);
  if (choices.error) throw new Error(`plan_choices: ${choices.error.message}`);
  if (taken.error) throw new Error(`user_courses: ${taken.error.message}`);

  // The whole offer of the plan ("Toda la oferta"), each subject marked with what the map says.
  // Confirmed this term counts as takeable even if the map moved on ("Final pendiente" before the
  // classes end). The Plan lists what is not "ok" only in "Toda la oferta" or while it is in A or B.
  const rowById = new Map(rows.map((o) => [o.id, o]));
  const confirmed = new Set<number>();
  for (const c of taken.data) {
    const row = rowById.get(c.offering_id as number);
    const subjectId = row && subjectOf(row);
    if (subjectId !== undefined) confirmed.add(subjectId);
  }
  const available = map.subjects.filter((s) => !!GROUP_OF[s.kind]);
  const eligibility = (id: number) => eligibilityOf(careerMap.displayState(progress, id, credits), confirmed.has(id));

  const coursesBy = new Map<number, PlanCourse[]>();
  for (const o of rows) {
    const subjectId = subjectOf(o);
    if (subjectId === undefined) continue;
    const teachers = o.teachers ?? [];
    const placed = withCampus(
      o.offering_blocks.map((b) => ({ ...b, campus: b.campus as CampusCode | null, async: b.is_async })),
      campusQuery(planId, o),
    );
    const blocks: ClassBlock[] = placed.map((b) => ({
      day: DAYS[b.weekday - 1],
      start: b.starts_at,
      end: b.ends_at,
      type: b.class_type ?? "",
      room: b.room,
      campus: b.campus ? CAMPUS[b.campus] : null,
      async: b.is_async,
    }));
    const list = coursesBy.get(subjectId) ?? [];
    list.push({
      id: String(o.id),
      subjectCode: o.siu_subject_code,
      subjectName: o.siu_subject_name,
      label: o.label,
      courseNumber: o.course_number,
      practice: o.practice,
      teachers,
      modality: o.modality,
      blocks,
      quota: o.quota,
      enrolled: o.enrolled,
      teacherList: shortTeacherList(teachers.map((t) => surname(t.nombre, []))),
      score: scoreOf.get(o.course_id)?.score ?? null,
    });
    coursesBy.set(subjectId, list);
  }

  const groupRank: Record<SubjectGroup, number> = { obligatorias: 0, electivas: 1, otras: 2 };
  const subjects: PlanSubject[] = available
    .filter((s) => coursesBy.has(s.id))
    .sort(
      (a, b) =>
        groupRank[GROUP_OF[a.kind]!] - groupRank[GROUP_OF[b.kind]!] ||
        (a.level ?? 99) - (b.level ?? 99) ||
        a.name.localeCompare(b.name, "es"),
    )
    .map((s) => ({
      code: String(s.id),
      name: s.name,
      credits: s.credits,
      group: GROUP_OF[s.kind]!,
      eligibility: eligibility(s.id),
      courses: coursesBy.get(s.id)!.sort((x, y) => x.label.localeCompare(y.label, "es", { numeric: true })),
    }));

  // Saved options, only for courses still on screen.
  const subjectOfCourse = new Map(subjects.flatMap((s) => s.courses.map((c) => [c.id, s.code] as const)));
  const saved: Record<OptionKey, Entry[]> = { A: [], B: [] };
  for (const c of choices.data) {
    const course = String(c.offering_id);
    const subject = subjectOfCourse.get(course);
    const option = c.option as OptionKey;
    if (subject && !saved[option].some((e) => e.subject === subject)) saved[option].push({ subject, course });
  }

  return { term: term.label, career, subjects, saved, enrolled: taken.data.map((t) => String(t.offering_id)), activities, ended };
}
