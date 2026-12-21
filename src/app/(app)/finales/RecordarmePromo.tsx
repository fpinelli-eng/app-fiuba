"use client";

import { forwardRef, useSyncExternalStore } from "react";
import { NavIcon } from "@/components/icons";
import { formatEnrollMoment } from "@/lib/exams/types";
import { formatDayMonth, parseDismissal, type PromoDismissal, type SoonestOpening } from "@/lib/reminders/promo";

// "Recordarme" more visible in Finales: a card for students without reminders (with the
// soonest opening among their pending finals), a status line once active, and "Avisame" on each
// table still to open. Everything from the data Finales already has: no extra queries.

// "Ahora no", remembered per device. Without localStorage (private mode) it lasts while the page is open.
const DISMISS_KEY = "recordarme-tarjeta";
let dismissMemory: string | null | undefined;
const dismissListeners = new Set<() => void>();

function readDismissRaw(): string | null {
  if (dismissMemory !== undefined) return dismissMemory;
  try {
    return localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}

function subscribeDismiss(listener: () => void) {
  dismissListeners.add(listener);
  return () => {
    dismissListeners.delete(listener);
  };
}

export function saveDismissal(dismissal: PromoDismissal) {
  const raw = JSON.stringify(dismissal);
  dismissMemory = raw;
  try {
    localStorage.setItem(DISMISS_KEY, raw);
  } catch {
    // Queda en memoria.
  }
  dismissListeners.forEach((listener) => listener());
}

/** The dismissal kept on this device (none while rendering on the server). */
export function useDismissal(): PromoDismissal | null {
  const raw = useSyncExternalStore(subscribeDismiss, readDismissRaw, () => null);
  return parseDismissal(raw);
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The card for students without reminders: what it does, the next opening, and one button. */
export const RecordarmeCard = forwardRef<
  HTMLButtonElement,
  { soonest: SoonestOpening; onActivate: () => void; onDismiss: () => void }
>(function RecordarmeCard({ soonest, onActivate, onDismiss }, ref) {
  return (
    <section
      aria-labelledby="recordarme-tarjeta-titulo"
      className="rounded-2xl border border-sky-line bg-sky px-4 pt-4 pb-3.5 text-sky-ink md:px-[22px] md:pt-5 md:pb-4"
    >
      <div className="flex items-start gap-3 md:gap-4">
        <span
          aria-hidden="true"
          className="grid size-11 flex-none place-items-center rounded-full bg-surface text-accent shadow-[0_2px_8px_-2px_var(--pop-shadow)] md:size-12"
        >
          <span className="grid origin-top motion-safe:animate-[bell-ring_1.1s_ease-out_0.6s_both]">
            <NavIcon name="bell" size={22} />
          </span>
        </span>
        <div className="min-w-0 flex-auto">
          <h2 id="recordarme-tarjeta-titulo" className="font-display text-[17px] leading-snug font-semibold tracking-[-0.01em] md:text-[19px]">
            No te pierdas la inscripción
          </h2>
          <p className="mt-1 text-[14.5px] leading-snug md:text-[15px]">Te mandamos un mail el día que abre la inscripción de tus finales.</p>
        </div>
      </div>

      <p className="mt-3 flex flex-wrap items-baseline gap-x-1.5 rounded-xl bg-surface/75 px-3.5 py-2.5 text-[14px] text-ink md:ml-16">
        <b className="font-semibold">{soonest.subjectName}</b>
        <span>
          abre el <b className="font-display text-[15px] font-semibold tabular-nums">{formatEnrollMoment(soonest.from)}</b>
        </span>
        {soonest.moreSubjects > 0 && (
          <span className="w-full text-[13.5px] text-muted sm:w-auto">
            <span className="hidden sm:inline">· </span>y {plural(soonest.moreSubjects, "materia", "materias")} más
          </span>
        )}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2 md:ml-16">
        <button
          ref={ref}
          type="button"
          onClick={onActivate}
          aria-haspopup="dialog"
          className="flex h-11 flex-auto items-center justify-center gap-2 rounded-[10px] bg-accent px-4 text-[14.5px] font-semibold text-on-accent hover:brightness-110 sm:flex-none"
        >
          <NavIcon name="bell" size={18} />
          Activar Recordarme
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="h-11 rounded-[10px] px-3.5 text-[14px] font-semibold text-sky-ink/85 underline-offset-4 hover:text-sky-ink hover:underline"
        >
          Ahora no
        </button>
      </div>
    </section>
  );
});

/** "Recordarme activo · 3 mesas · próximo aviso: 24/11 · Editar", in the title row. */
export const RecordarmeStatus = forwardRef<HTMLButtonElement, { count: number; next: string | null; onEdit: () => void }>(
  function RecordarmeStatus({ count, next, onEdit }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        onClick={onEdit}
        aria-haspopup="dialog"
        className="flex min-h-10 max-w-full items-center gap-2 rounded-full border border-mint-line bg-mint py-1.5 pr-3.5 pl-2 text-left text-[13.5px] leading-snug text-mint-ink"
      >
        <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-full bg-surface">
          <NavIcon name="bell" size={15} />
        </span>
        <span className="min-w-0">
          <b className="font-semibold">Recordarme activo</b> · {plural(count, "mesa", "mesas")}
          {next && <> · próximo aviso: {formatDayMonth(next)}</>}
        </span>
        <span className="flex-none pl-1 font-semibold underline underline-offset-2">Editar</span>
      </button>
    );
  },
);

/** "Avisame" on a table still to open; pressed, "Te avisamos el 24/11" (tapping again takes it out). */
export function RemindToggle({
  on,
  saving,
  disabled,
  day,
  label,
  onToggle,
}: {
  on: boolean;
  saving: boolean;
  disabled: boolean;
  /** "24/11": the day the enrollment opens. */
  day: string;
  /** "Análisis Matemático II, Mié 9/12": for screen readers. */
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onToggle}
      className={`flex h-9 flex-none items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold whitespace-nowrap disabled:cursor-wait disabled:opacity-70 ${
        on ? "border-mint-line bg-mint text-mint-ink" : "border-line-strong bg-surface text-ink hover:border-accent hover:text-accent"
      }`}
    >
      {on ? <BellOn /> : <NavIcon name="bell" size={15} />}
      {saving ? "Guardando…" : on ? `Te avisamos el ${day}` : "Avisame"}
      <span className="sr-only"> · {label}</span>
    </button>
  );
}

function BellOn() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <path d="M10 20.5a2.2 2.2 0 0 0 4 0" fill="none" strokeLinecap="round" />
    </svg>
  );
}
