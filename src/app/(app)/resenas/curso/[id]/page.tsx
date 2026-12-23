import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { StarIcon, Stars } from "@/components/Stars";
import { APP_NAME } from "@/lib/app";
import { getCourse } from "@/lib/reviews/catalog";
import { getMyReviewOf } from "@/lib/reviews/mine";
import { summaryCredit } from "@/lib/reviews/ai-summary";
import { getCourseAiSummary } from "@/lib/reviews/ai-summary-data";
import { formatScore } from "@/lib/reviews/types";
import { requireProfile } from "@/lib/session";
import { MyReview } from "./MyReview";

export const metadata: Metadata = { title: `Curso · ${APP_NAME}` };

// Ficha de un curso (prototipo 10-resenas-ficha-curso): puntaje, distribución, otros cursos y comentarios.
// Puntaje y comentarios suman las reseñas de la app y las opiniones históricas de Dolly FIUBA (GPL-3.0,
// LUGFi: el crédito debajo de la lista es condición de la licencia). Se muestran todos los comentarios de
// la app y los de Dolly más nuevos; "Ver todos los comentarios" (?comentarios=todos) trae el resto.
export default async function CursoPage({ params, searchParams }: PageProps<"/resenas/curso/[id]">) {
  const account = await requireProfile();
  const { id } = await params;
  const courseId = Number(id);
  if (!Number.isInteger(courseId)) notFound();
  const allComments = (await searchParams).comentarios === "todos";
  const [course, mine, aiSummary] = await Promise.all([
    getCourse(courseId, account.planId!, { allComments }),
    getMyReviewOf(courseId),
    getCourseAiSummary(courseId),
  ]);
  if (!course) notFound();

  // En el celular y en pantallas medianas va debajo del puntaje; desde lg, arriba de los comentarios.
  const summaryCard = aiSummary && (
    <Card label="RESUMEN DE LAS RESEÑAS">
      <p className="text-[15px]">{aiSummary.summary}</p>
      {(aiSummary.positives.length > 0 || aiSummary.negatives.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          {aiSummary.positives.length > 0 && <Points title="Lo que destacan" items={aiSummary.positives} kind="plus" />}
          {aiSummary.negatives.length > 0 && <Points title="Lo que critican" items={aiSummary.negatives} kind="minus" />}
        </div>
      )}
      <p className="text-[13px] text-muted">{summaryCredit(aiSummary)}</p>
    </Card>
  );
  const total = course.score?.count ?? 0;
  const withComment = course.commentCount;

  return (
    <main className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 pt-5 pb-8 md:gap-5 md:px-6 md:pt-7 md:pb-14">
      <div>
        <div className="text-sm text-muted">
          {/* El breadcrumb es el "volver" en el celular: el link tiene que ser fácil de tocar. */}
          <Link href="/resenas" className="inline-block py-2 underline md:inline md:py-0">
            Reseñas de cursos
          </Link>{" "}
          › {course.subject?.name}
          {course.subject?.credits ? ` · ${course.subject.credits} C` : ""}
        </div>
        <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.01em] md:text-[34px]">{course.label}</h1>
        <div className="text-base font-medium text-ink-2">{course.teachers}</div>
      </div>

      <div className="flex flex-wrap items-start gap-4 md:gap-5">
        <div className="flex flex-[1_1_320px] flex-col gap-4 md:gap-5">
          <Card label="PUNTAJE DE LOS ALUMNOS">
            {course.score ? (
              <>
                <div className="flex items-center gap-4">
                  <div className="text-[56px] leading-none font-semibold">{formatScore(course.score.average)}</div>
                  <div className="flex flex-col gap-1">
                    <Stars value={course.score.average} size={20} label={`${formatScore(course.score.average)} de 5 estrellas`} />
                    <div className="text-[13px] text-muted">
                      {total} {total === 1 ? "reseña" : "reseñas"}
                    </div>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  {course.distribution.map((n, i) => (
                    <div key={i} className="grid grid-cols-[34px_minmax(0,1fr)_28px] items-center gap-2.5 text-[13px]">
                      <span>{5 - i} ★</span>
                      <div className="h-2 overflow-hidden rounded-lg bg-disabled">
                        <div className="h-2 rounded-lg bg-star" style={{ width: `${total ? (n / total) * 100 : 0}%` }} />
                      </div>
                      <span className="text-right text-muted">{n}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="text-muted">Sin reseñas todavía.</div>
            )}
          </Card>

          {summaryCard && <div className="lg:hidden">{summaryCard}</div>}

          <MyReview courseId={courseId} mine={mine} />

          {course.otherCourses.length > 0 && (
            <Card label="OTROS CURSOS DE LA MATERIA">
              <div className="flex flex-col">
                {course.otherCourses.map((c) => (
                  <Link key={c.courseId} href={`/resenas/curso/${c.courseId}`} className="flex items-center justify-between gap-3 border-t border-disabled py-3 first:border-t-0 first:pt-0">
                    <div className="min-w-0">
                      <div className="font-semibold">{c.label}</div>
                      <div className="text-[13px] text-muted">{[c.teachers, c.schedule].filter(Boolean).join(" · ")}</div>
                    </div>
                    {c.score ? (
                      <span className="flex flex-none items-center gap-1 text-sm font-semibold">
                        <StarIcon />
                        {formatScore(c.score.average)} <span className="font-normal text-muted">({c.score.count})</span>
                      </span>
                    ) : (
                      <span className="flex-none text-[13px] text-muted">Sin reseñas</span>
                    )}
                  </Link>
                ))}
              </div>
            </Card>
          )}
        </div>

        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-4 md:gap-5">
          {summaryCard && <div className="hidden lg:block">{summaryCard}</div>}
          <section aria-label="Comentarios" className="flex min-w-0 flex-col rounded-2xl border border-line bg-surface p-5 md:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3 pb-3">
              <div className="text-xs font-semibold tracking-[0.08em] text-muted">COMENTARIOS</div>
              {total > 0 && (
                <span className="text-[13px] text-muted">
                  {withComment} de {total} {total === 1 ? "reseña tiene" : "reseñas tienen"} comentario · más recientes primero
                </span>
              )}
            </div>
            {withComment === 0 && <div className="border-t border-disabled py-4 text-muted">Todavía no hay comentarios.</div>}
            {course.comments.map((c) => (
              <article key={c.key} className="flex flex-col gap-1.5 border-t border-disabled py-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                    <Stars value={c.stars} size={14} />
                    {c.source === "dolly" ? (
                      <span>
                        {c.teacher} · {c.termLabel} ·{" "}
                        <a href="https://github.com/lugfi/dolly" target="_blank" rel="noopener noreferrer" className="font-normal text-muted underline">
                          vía Dolly
                        </a>
                      </span>
                    ) : c.teacher ? (
                      <span>
                        {c.termLabel} <span className="font-normal text-muted">· con {c.teacher}</span>
                      </span>
                    ) : (
                      c.termLabel
                    )}
                  </span>
                  {c.pinned && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-lavender px-2.5 py-0.5 text-xs font-semibold text-lavender-ink">
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M15 3l6 6-3 1-4 4 1 5-2 1-4-5-5 5-1-1 5-5-5-4 1-2 5 1 4-4z" />
                      </svg>
                      Destacada
                    </span>
                  )}
                </div>
                <p className="text-[15px]">{c.comment}</p>
              </article>
            ))}
            {course.comments.length < withComment && (
              <div className="border-t border-disabled py-4 text-sm">
                <Link href={`/resenas/curso/${courseId}?comentarios=todos`} className="underline">
                  Ver todos los comentarios
                </Link>
              </div>
            )}
            {course.dollyCount > 0 && (
              <p className="border-t border-disabled pt-4 text-[13px] text-muted">
                Incluye opiniones históricas de{" "}
                <a href="https://github.com/lugfi/dolly" target="_blank" rel="noopener noreferrer" className="underline">
                  Dolly FIUBA
                </a>
                , de LUGFi.
              </p>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

function Card({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 md:p-6">
      <div className="text-xs font-semibold tracking-[0.08em] text-muted">{label}</div>
      {children}
    </section>
  );
}

// Lo que destacan / critican: el signo (+ / −) y el título dicen lo mismo que el color.
function Points({ title, items, kind }: { title: string; items: string[]; kind: "plus" | "minus" }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="flex flex-col gap-1.5">
        {items.map((item) => (
          <li key={item} className="flex gap-2 text-sm text-ink-2">
            <span
              aria-hidden="true"
              className={`mt-0.5 grid size-[18px] flex-none place-items-center rounded-full text-[13px] leading-none font-bold ${kind === "plus" ? "bg-mint text-mint-ink" : "bg-peach text-peach-ink"}`}
            >
              {kind === "plus" ? "+" : "−"}
            </span>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
