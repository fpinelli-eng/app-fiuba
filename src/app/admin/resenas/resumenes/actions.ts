"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/data";
import { buenosAiresDate } from "@/lib/news/model";
import { parseSummaryUpload } from "@/lib/reviews/ai-summary";
import { createClient } from "@/lib/supabase/server";

export type UploadState = { ok: boolean; message: string } | null;

const MAX_BYTES = 2_000_000;

/** "Cargar resúmenes": all or nothing; a course that no longer exists rejects the upload. */
export async function uploadSummaries(
  _prev: UploadState,
  form: FormData,
): Promise<UploadState> {
  await requireAdmin();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, message: "Elegí el archivo con los resúmenes." };
  if (file.size > MAX_BYTES)
    return { ok: false, message: "El archivo es demasiado grande." };
  const parsed = parseSummaryUpload(await file.text());
  if (!parsed.ok) return { ok: false, message: parsed.error };

  const supabase = await createClient();
  const ids = parsed.rows.map((r) => r.courseId);
  const known = await supabase.from("courses").select("id").in("id", ids);
  if (known.error)
    return {
      ok: false,
      message: "No pudimos revisar los cursos. Probá de nuevo.",
    };
  const exists = new Set(known.data.map((c) => c.id as number));
  const unknown = ids.filter((id) => !exists.has(id));
  if (unknown.length)
    return {
      ok: false,
      message: `No existen estos cursos: ${unknown.slice(0, 10).join(", ")}${unknown.length > 10 ? "…" : ""}.`,
    };

  const today = buenosAiresDate();
  const { error } = await supabase.from("course_ai_summaries").upsert(
    parsed.rows.map((r) => ({
      course_id: r.courseId,
      summary: r.summary,
      positives: r.positives,
      negatives: r.negatives,
      review_count: r.reviewCount,
      generated_on: today,
    })),
    { onConflict: "course_id" },
  );
  if (error)
    return {
      ok: false,
      message: "No pudimos guardar los resúmenes. Probá de nuevo.",
    };
  revalidatePath("/admin/resenas/resumenes");
  revalidatePath("/resenas", "layout");
  const n = parsed.rows.length;
  return {
    ok: true,
    message: `Listo: ${n} ${n === 1 ? "resumen cargado" : "resúmenes cargados"}.`,
  };
}
