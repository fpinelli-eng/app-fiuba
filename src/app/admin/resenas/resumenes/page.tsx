import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME } from "@/lib/app";
import { getSummaryStatus } from "@/lib/admin/ai-summaries";
import { MIN_COMMENTS } from "@/lib/reviews/ai-summary";
import { UploadForm } from "./UploadForm";

export const metadata: Metadata = {
  title: `Resúmenes · Administración · ${APP_NAME}`,
};

const day = (iso: string) => iso.split("-").reverse().join("/");

// Resúmenes con IA de las reseñas (docs/RESUMENES.md): se descargan los comentarios, se resumen en una
// sesión de Claude y se cargan acá. El layout de /admin ya exige ser administrador.
export default async function AdminSummariesPage() {
  const status = await getSummaryStatus();
  return (
    <main className="mx-auto flex w-full max-w-[980px] flex-col gap-[18px] px-4 pt-6 pb-10 md:px-6 md:pt-8 md:pb-14">
      <div>
        <Link href="/admin/resenas" className="inline-block py-1 text-sm text-muted underline">
          Reseñas
        </Link>
        <h1 className="text-[30px] font-semibold">Resúmenes de reseñas</h1>
        <div className="text-muted">
          {status.missing
            ? "Falta aplicar la migración de los resúmenes en la base."
            : status.count === 0
              ? "Todavía no hay resúmenes cargados."
              : `${status.count} ${status.count === 1 ? "curso tiene" : "cursos tienen"} resumen · última carga ${day(status.lastOn!)}`}
        </div>
      </div>

      <section
        aria-labelledby="step1"
        className="flex flex-col gap-3 rounded-[18px] border border-line bg-surface px-6 py-[22px]"
      >
        <h2 id="step1" className="text-[19px] font-semibold">
          1. Descargar las reseñas
        </h2>
        <p className="text-sm text-ink-2">
          Los comentarios visibles de cada curso con {MIN_COMMENTS} o más, sin
          autores. Pasáselo a Claude junto con <code>docs/RESUMENES.md</code>.
        </p>
        <div>
          <a
            href="/admin/resenas/resumenes/datos"
            download
            className="inline-flex h-10 items-center rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold text-ink"
          >
            Descargar reseñas para resumir
          </a>
        </div>
      </section>

      <section
        aria-labelledby="step2"
        className="flex flex-col gap-3 rounded-[18px] border border-line bg-surface px-6 py-[22px]"
      >
        <h2 id="step2" className="text-[19px] font-semibold">
          2. Cargar los resúmenes
        </h2>
        <p className="text-sm text-ink-2">
          Reemplaza el resumen de cada curso que venga en el archivo; los demás
          no se tocan.
        </p>
        <UploadForm />
      </section>
    </main>
  );
}
