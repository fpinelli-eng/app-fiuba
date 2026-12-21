import { requireAdmin } from "@/lib/admin/data";
import { getSummaryExport } from "@/lib/admin/ai-summaries";
import { buenosAiresDate } from "@/lib/news/model";

// "Descargar reseñas para resumir": the visible comments of each course with enough of them, for a
// Claude session (docs/RESUMENES.md). Route handlers are not covered by the /admin layout, so it
// checks the admin itself. Never review ids or authors.
export async function GET() {
  await requireAdmin();
  const courses = await getSummaryExport();
  const today = buenosAiresDate();
  const body = {
    generated_on: today,
    instructions:
      'Seguí docs/RESUMENES.md del repo fpinelli-eng/app-fiuba. Devolvé {"summaries": [...]} y cargalo en Administración → Reseñas → Resúmenes con IA.',
    courses,
  };
  return new Response(JSON.stringify(body, null, 1), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="resenas-para-resumir-${today}.json"`,
      "cache-control": "no-store",
    },
  });
}
