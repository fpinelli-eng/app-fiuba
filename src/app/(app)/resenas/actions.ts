"use server";

import { commentProblem } from "@/lib/reviews/filter";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/session";
import { TAG } from "@/lib/cache/keys";
import { expireTags } from "@/lib/cache/shared";
import { getCurrentTermRow, getSharedPlan } from "@/lib/cache/catalog";
import { normalizeText } from "@/lib/map/model";

export type SubmitResult = { ok: true } | { ok: false; error: string };

// Una reseña por alumno y curso: las dos acciones la crean o la editan. El filtro de comentarios
// se vuelve a correr acá: en el navegador se puede saltear, en el servidor no.

function check(stars: number, comment: string): { text: string } | { ok: false; error: string } {
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return { ok: false, error: "Elegí de 1 a 5 estrellas." };
  const text = comment.trim();
  const problem = text ? commentProblem(text) : null;
  return problem ? { ok: false, error: problem } : { text };
}

/** Reseña pendiente de un curso cursado. */
export async function submitReview(offeringId: number, stars: number, comment: string): Promise<SubmitResult> {
  await requireProfile();
  const c = check(stars, comment);
  if (!("text" in c)) return c;
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_review", { p_offering_id: offeringId, p_stars: stars, p_comment: c.text || null });
  if (error) return { ok: false, error: "No pudimos guardar tu reseña. Probá de nuevo." };
  // Course scores are cached for every plan that offers the course (src/lib/cache/).
  expireTags(TAG.scores);
  return { ok: true };
}

/** Reseña libre desde la ficha del curso: cualquier curso, se haya cursado o no. */
export async function reviewCourse(courseId: number, stars: number, comment: string): Promise<SubmitResult> {
  await requireProfile();
  const c = check(stars, comment);
  if (!("text" in c)) return c;
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_course", { p_course_id: courseId, p_stars: stars, p_comment: c.text || null });
  if (error) return { ok: false, error: "No pudimos guardar tu reseña. Probá de nuevo." };
  // Course scores are cached for every plan that offers the course (src/lib/cache/).
  expireTags(TAG.scores);
  return { ok: true };
}

type TakenRow = { offering_id: number; offerings: { siu_subject_code: string; siu_subject_name: string } | null };

/**
 * "No lo cursé": saca un curso de la cursada del alumno (user_courses), por ejemplo si lo
 * confirmó por error o lo dejó. Deja de estar entre sus reseñas pendientes y, si es del
 * cuatrimestre actual, su materia vuelve a quedar sin marcar en el mapa (solo si estaba en
 * "Cursando" y no le queda otro curso de esa materia). Las reseñas ya enviadas no se tocan.
 */
export async function dropTakenCourse(courseId: number, termId: string): Promise<SubmitResult> {
  const account = await requireProfile();
  if (!Number.isInteger(courseId) || courseId <= 0 || !/^\d{4}-[12]C$/.test(termId)) return { ok: false, error: "Curso inválido." };
  const supabase = await createClient();
  const failed = { ok: false as const, error: "No pudimos sacar el curso. Probá de nuevo." };

  const taken = await supabase
    .from("user_courses")
    .select("offering_id, offerings!inner(siu_subject_code, siu_subject_name)")
    .eq("user_id", account.id)
    .eq("offerings.course_id", courseId)
    .eq("offerings.term_id", termId);
  if (taken.error) return failed;
  const rows = taken.data as unknown as TakenRow[];
  if (!rows.length) return { ok: true }; // already out (another tab)

  const removed = await supabase
    .from("user_courses")
    .delete()
    .eq("user_id", account.id)
    .in("offering_id", rows.map((r) => r.offering_id));
  if (removed.error) return failed;

  // The map: only for the current term ("Cursando" means now).
  const current = await getCurrentTermRow();
  if (current?.id !== termId || !account.planId) return { ok: true };
  const plan = await getSharedPlan(account.planId);
  const byCode = new Map(plan.siuCodes.map((c) => [c.siu_code, c.subject_id]));
  const byName = new Map(plan.subjects.map((s) => [normalizeText(s.name), s.id]));
  const subjectOf = (o: TakenRow["offerings"]) =>
    o ? (byCode.get(o.siu_subject_code) ?? byName.get(normalizeText(o.siu_subject_name))) : undefined;

  const left = await supabase
    .from("user_courses")
    .select("offering_id, offerings!inner(siu_subject_code, siu_subject_name)")
    .eq("user_id", account.id)
    .eq("offerings.term_id", termId);
  if (left.error) return { ok: true };
  const stillTaken = new Set((left.data as unknown as TakenRow[]).map((r) => subjectOf(r.offerings)));
  const toClear = [...new Set(rows.map((r) => subjectOf(r.offerings)))].filter(
    (id): id is number => id !== undefined && !stillTaken.has(id),
  );
  if (toClear.length) {
    await supabase.from("user_subjects").delete().eq("user_id", account.id).eq("status", "in_progress").in("subject_id", toClear);
  }
  return { ok: true };
}
