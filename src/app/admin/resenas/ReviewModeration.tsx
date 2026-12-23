"use client";

import Link from "next/link";
import { useState } from "react";
import type { ModerationReview } from "@/lib/admin/reviews";
import { careerCounts, careerLabel, filterByCareer, type CareerRef } from "@/lib/admin/review-careers";
import { groupReviewsBySubject } from "@/lib/admin/review-subjects";
import { setReviewHidden, setReviewPinned } from "./actions";

// Pestaña Reseñas de Administración (prototipo 13): buscar, fijar ("Destacada") y eliminar
// con deshacer, y filtrar por carrera (?carrera=industrial). Una materia de varias carreras
// aparece en cada una. Los cambios se ven al instante y vuelven atrás si la base no los acepta.
// La lista se agrupa por materia en paneles desplegables (cerrados; con una búsqueda se abren).

type Filter = "todas" | "fijadas" | "eliminadas";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "todas", label: "Todas" },
  { key: "fijadas", label: "Fijadas" },
  { key: "eliminadas", label: "Eliminadas" },
];

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`motion-safe:transition-transform motion-safe:duration-200 ${open ? "rotate-180" : ""}`}
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function ReviewModeration({
  reviews: initial,
  careers,
  initialCareer,
}: {
  reviews: ModerationReview[];
  careers: CareerRef[];
  initialCareer: string | null;
}) {
  const [reviews, setReviews] = useState(initial);
  const [filter, setFilter] = useState<Filter>("todas");
  const [career, setCareer] = useState<string | null>(initialCareer);
  const [query, setQuery] = useState("");
  // Subject panels (by key) open outside a search, and those closed during the current search.
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [searchClosed, setSearchClosed] = useState<Set<string>>(new Set());
  // Hidden in this visit: shown as "Reseña eliminada · Deshacer" until the page reloads.
  const [justHidden, setJustHidden] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const patch = (id: number, change: Partial<ModerationReview>) =>
    setReviews((list) => list.map((r) => (r.id === id ? { ...r, ...change } : r)));

  async function pin(r: ModerationReview) {
    patch(r.id, { pinned: !r.pinned });
    const res = await setReviewPinned(r.id, !r.pinned);
    if (res.error) {
      patch(r.id, { pinned: r.pinned });
      setError(res.error);
    }
  }

  async function hide(r: ModerationReview, hidden: boolean) {
    patch(r.id, { hidden });
    setJustHidden((s) => {
      const next = new Set(s);
      if (hidden) next.add(r.id);
      else next.delete(r.id);
      return next;
    });
    const res = await setReviewHidden(r.id, hidden);
    if (res.error) {
      patch(r.id, { hidden: !hidden });
      setError(res.error);
    }
  }

  // Kept in the URL without asking the server again (it survives a reload).
  function chooseCareer(id: string | null) {
    setCareer(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("carrera", id);
    else url.searchParams.delete("carrera");
    window.history.replaceState(window.history.state, "", url);
  }

  const nameOf = new Map(careers.map((c) => [c.id, careerLabel(c.name)]));
  const q = plain(query.trim());
  // Tab and search first; the career filter goes last so the selector counts what each career would show.
  const matching = reviews.filter((r) => {
    if (filter === "fijadas" && !(r.pinned && !r.hidden)) return false;
    if (filter === "eliminadas" && !r.hidden) return false;
    if (filter === "todas" && r.hidden && !justHidden.has(r.id)) return false;
    return !q || plain(`${r.subject} ${r.teachers} ${r.comment ?? ""}`).includes(q);
  });
  const counts = careerCounts(matching, careers);
  const visible = filterByCareer(matching, career);
  const total = filterByCareer(reviews.filter((r) => !r.hidden), career).length;

  const groups = groupReviewsBySubject(visible);
  // With a search, every panel left (they all have matches) starts open; closing one only lasts for that search.
  const openKeys = new Set(groups.map((g) => g.key).filter((k) => (q ? !searchClosed.has(k) : open.has(k))));
  const allOpen = groups.length > 0 && openKeys.size === groups.length;

  function toggle(key: string) {
    const flip = (set: Set<string>) => {
      const next = new Set(set);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    };
    if (q) setSearchClosed(flip);
    else setOpen(flip);
  }

  function toggleAll() {
    const keys = groups.map((g) => g.key);
    if (allOpen) {
      setOpen(new Set());
      if (q) setSearchClosed(new Set(keys));
    } else {
      setOpen((s) => new Set([...s, ...keys]));
      setSearchClosed(new Set());
    }
  }

  const renderReview = (r: ModerationReview) =>
    r.hidden && filter === "todas" ? (
      <div key={r.id} className="flex items-center justify-between gap-4 border-t border-line bg-bg px-6 py-3 first:border-t-0">
        <span className="text-sm text-muted">
          Reseña eliminada · {r.subject} · {r.course}
        </span>
        <button type="button" onClick={() => hide(r, false)} className="text-sm text-muted underline">
          Deshacer
        </button>
      </div>
    ) : (
      <article
        key={r.id}
        className={`flex flex-col gap-2 border-t border-line px-6 py-4 first:border-t-0 ${r.pinned && !r.hidden ? "bg-accent-soft" : ""}`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="font-semibold">
              {r.subject}
              {r.course && ` · ${r.course}`}
              {r.pinned && !r.hidden && (
                <span className="ml-2 rounded-full bg-lavender px-2 py-px text-[11.5px] font-semibold text-lavender-ink">Destacada</span>
              )}
            </div>
            {r.careers.length > 0 && (
              <div className="mt-0.5 flex flex-wrap gap-1" aria-label="Carreras">
                {r.careers.map((c) => (
                  <span
                    key={c}
                    className={`rounded-full px-2 py-px text-[11.5px] ${c === career ? "bg-lavender font-semibold text-lavender-ink" : "bg-bg text-muted"}`}
                  >
                    {nameOf.get(c) ?? c}
                  </span>
                ))}
              </div>
            )}
            <div className="text-[13px] text-muted">
              <span className="tracking-[1px] text-star" aria-label={`${r.stars} de 5 estrellas`}>
                {"★".repeat(r.stars)}
              </span>
              <span className="tracking-[1px] text-line-strong" aria-hidden="true">
                {"★".repeat(5 - r.stars)}
              </span>
              {r.teachers && ` · ${r.teachers}`} · {r.term}
            </div>
          </div>
          <div className="flex flex-none items-center gap-4">
            {r.hidden ? (
              <button type="button" onClick={() => hide(r, false)} className="text-sm font-semibold text-accent">
                Restaurar
              </button>
            ) : (
              <>
                <button
                  type="button"
                  aria-pressed={r.pinned}
                  onClick={() => pin(r)}
                  className={`text-sm font-semibold ${r.pinned ? "text-accent" : "text-muted hover:text-ink"}`}
                >
                  {r.pinned ? "Desfijar" : "Fijar"}
                </button>
                <button type="button" onClick={() => hide(r, true)} className="text-sm font-semibold text-danger">
                  Eliminar
                </button>
              </>
            )}
          </div>
        </div>
        {r.comment ? (
          <p className="text-[14.5px] text-ink-2">{r.comment}</p>
        ) : (
          <p className="text-[13px] text-muted">Sin comentario</p>
        )}
      </article>
    );

  return (
    <main className="mx-auto flex w-full max-w-[1000px] flex-col gap-4 px-4 pt-6 pb-10 md:px-6 md:pt-8 md:pb-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[30px] font-semibold">Reseñas</h1>
          <div className="text-muted">
            {total} {total === 1 ? "reseña publicada" : "reseñas publicadas"}
            {career && ` en ${nameOf.get(career)}`}
          </div>
          <Link href="/admin/resenas/resumenes" className="mt-1 inline-block text-sm text-accent underline">
            Resúmenes con IA
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex rounded-[10px] border border-line bg-surface p-[3px]">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={`h-[34px] rounded-lg px-3.5 text-sm ${
                  filter === f.key ? "bg-lavender font-semibold text-lavender-ink" : "text-muted hover:text-ink"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <label htmlFor="carrera-resena" className="sr-only">
            Carrera
          </label>
          <select
            id="carrera-resena"
            value={career ?? ""}
            onChange={(e) => chooseCareer(e.target.value || null)}
            className="h-[42px] w-full rounded-[10px] md:w-auto border border-line-strong bg-surface px-3 text-sm text-ink"
          >
            <option value="">Todas las carreras ({counts.all})</option>
            {careers.map((c) => (
              <option key={c.id} value={c.id}>
                {careerLabel(c.name)} ({counts.byCareer.get(c.id) ?? 0})
              </option>
            ))}
          </select>
          <label htmlFor="buscar-resena" className="sr-only">
            Buscar materia, docente o texto
          </label>
          <input
            id="buscar-resena"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSearchClosed(new Set());
            }}
            placeholder="Buscar materia, docente o texto"
            className="h-[42px] w-full rounded-[10px] md:w-[280px] border border-line-strong bg-surface px-3.5 text-sm text-ink"
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-[10px] bg-peach px-3 py-2 text-[13px] text-peach-ink">
          {error}
        </p>
      )}

      {groups.length > 0 && (
        <div className="flex items-center justify-between gap-4 px-1">
          <span className="text-sm text-muted">
            {groups.length} {groups.length === 1 ? "materia" : "materias"}
          </span>
          <button type="button" onClick={toggleAll} className="text-sm font-semibold text-accent">
            {allOpen ? "Cerrar todas" : "Abrir todas"}
          </button>
        </div>
      )}

      <section className="overflow-hidden rounded-[18px] border border-line bg-surface">
        {groups.map((g) => {
          const isOpen = openKeys.has(g.key);
          const panelId = `materia-${g.key}`;
          return (
            <div key={g.key} className="border-t border-line first:border-t-0">
              <h2>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggle(g.key)}
                  className="flex min-h-[56px] w-full items-center justify-between gap-3 px-6 py-3 text-left hover:bg-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                >
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold">{g.subject}</span>
                    {g.pinned > 0 && (
                      <span className="rounded-full bg-lavender px-2 py-px text-[11.5px] font-semibold text-lavender-ink">
                        {g.pinned} {g.pinned === 1 ? "fijada" : "fijadas"}
                      </span>
                    )}
                    {g.hidden > 0 && (
                      <span className="rounded-full bg-bg px-2 py-px text-[11.5px] text-muted">
                        {g.hidden} {g.hidden === 1 ? "eliminada" : "eliminadas"}
                      </span>
                    )}
                  </span>
                  <span className="flex flex-none items-center gap-3 text-[13px] text-muted">
                    <span>
                      {g.reviews.length} {g.reviews.length === 1 ? "reseña" : "reseñas"}
                    </span>
                    {g.average !== null && (
                      <span aria-label={`promedio ${g.average.toLocaleString("es-AR")} de 5 estrellas`}>
                        <span className="text-star" aria-hidden="true">
                          ★
                        </span>{" "}
                        <span aria-hidden="true">{g.average.toLocaleString("es-AR")}</span>
                      </span>
                    )}
                    <Chevron open={isOpen} />
                  </span>
                </button>
              </h2>
              <div id={panelId} hidden={!isOpen} className="border-t border-line">
                {isOpen && g.reviews.map(renderReview)}
              </div>
            </div>
          );
        })}
        {groups.length === 0 && <div className="px-6 py-5 text-muted">No hay reseñas con ese filtro.</div>}
      </section>
    </main>
  );
}
