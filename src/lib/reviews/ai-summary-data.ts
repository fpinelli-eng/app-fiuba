import { createClient } from "@/lib/supabase/server";
import type { CourseAiSummary } from "./ai-summary";

/** The AI summary of a course's reviews, if one was uploaded (server only). */
export async function getCourseAiSummary(
  courseId: number,
): Promise<CourseAiSummary | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("course_ai_summaries")
    .select("summary, positives, negatives, review_count, generated_on")
    .eq("course_id", courseId)
    .maybeSingle();
  // Without the table yet (Vercel previews share the production database), no summary.
  if (error || !data) return null;
  return {
    summary: data.summary as string,
    positives: (data.positives as string[]) ?? [],
    negatives: (data.negatives as string[]) ?? [],
    reviewCount: data.review_count as number,
    generatedOn: data.generated_on as string,
  };
}
