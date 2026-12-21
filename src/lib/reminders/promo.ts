// "Recordarme" at the top of Finales: what to show (a card to start, a status line once active, or
// nothing) and the facts it shows, from the data Finales already has (no extra queries). Pure, so it
// runs in the browser and is tested.

import { enrollmentStatus, type ExamSubjectView, type ExamTableView } from "../exams/types";
import type { ExamReminderView } from "./model";

/** The card comes back this many days after "Ahora no", or when the next opening is this far after the dismissed one (next exam period). */
export const PROMO_SNOOZE_DAYS = 28;

/** The soonest enrollment opening among the student's pending finals. */
export interface SoonestOpening {
  subjectName: string;
  /** "YYYY-MM-DDTHH:MM", Buenos Aires time. */
  from: string;
  /** Other pending subjects with a table still to open. */
  moreSubjects: number;
}

/** "Ahora no", remembered per device: when, and the opening the card was showing. */
export interface PromoDismissal {
  at: string;
  from: string;
}

export type RecordarmePromo =
  | { kind: "none" }
  | { kind: "card"; soonest: SoonestOpening }
  | { kind: "status"; count: number; next: string | null };

/** Tables whose enrollment has not opened yet. */
export function opensLater(t: Pick<ExamTableView, "enrollFrom" | "enrollTo">, now: string): boolean {
  return enrollmentStatus(t, now).kind === "soon";
}

export function soonestOpening(pending: ExamSubjectView[], now: string): SoonestOpening | null {
  let best: { subjectName: string; from: string } | null = null;
  let subjects = 0;
  for (const s of pending) {
    const froms = s.tables.filter((t) => opensLater(t, now)).map((t) => t.enrollFrom!);
    if (froms.length === 0) continue;
    subjects++;
    const from = froms.reduce((a, b) => (b < a ? b : a));
    if (!best || from < best.from) best = { subjectName: s.name, from };
  }
  return best && { ...best, moreSubjects: subjects - 1 };
}

/** The next reminder mail: the soonest opening still ahead among the reminders of the plan. */
export function nextReminder(reminders: ExamReminderView[], planId: string, now: string): string | null {
  const ahead = reminders.filter((r) => r.planId === planId && r.enrollFrom && r.enrollFrom > now).map((r) => r.enrollFrom!);
  return ahead.length ? ahead.reduce((a, b) => (b < a ? b : a)) : null;
}

/** "YYYY-MM-DDTHH:MM" plus some days. */
export function addDays(moment: string, days: number): string {
  const [date, time = "00:00"] = moment.split("T");
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return `${next.toISOString().slice(0, 10)}T${time}`;
}

/** Whether "Ahora no" still hides the card. */
export function dismissalActive(dismissal: PromoDismissal | null, soonestFrom: string, now: string): boolean {
  if (!dismissal) return false;
  if (now >= addDays(dismissal.at, PROMO_SNOOZE_DAYS)) return false;
  if (soonestFrom >= addDays(dismissal.from, PROMO_SNOOZE_DAYS)) return false;
  return true;
}

/**
 * Students with reminders of their plan see a status line; without any, a card when one of their
 * pending finals has a table still to open (and they did not say "Ahora no" lately). null reminders:
 * the database does not have them yet, nothing.
 */
export function recordarmePromo(input: {
  reminders: ExamReminderView[] | null;
  planId: string;
  pending: ExamSubjectView[];
  now: string;
  dismissal: PromoDismissal | null;
}): RecordarmePromo {
  const { reminders, planId, pending, now, dismissal } = input;
  if (reminders === null) return { kind: "none" };
  const count = reminders.filter((r) => r.planId === planId).length;
  if (count > 0) return { kind: "status", count, next: nextReminder(reminders, planId, now) };
  const soonest = soonestOpening(pending, now);
  if (!soonest || dismissalActive(dismissal, soonest.from, now)) return { kind: "none" };
  return { kind: "card", soonest };
}

/** "2026-11-24T10:00" → "24/11" */
export function formatDayMonth(moment: string): string {
  const [, m, d] = moment.slice(0, 10).split("-").map(Number);
  return `${d}/${m}`;
}

/** Reads what localStorage kept; anything odd counts as no dismissal. */
export function parseDismissal(raw: string | null): PromoDismissal | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (v && typeof v === "object" && typeof (v as PromoDismissal).at === "string" && typeof (v as PromoDismissal).from === "string") {
      return { at: (v as PromoDismissal).at, from: (v as PromoDismissal).from };
    }
  } catch {
    // Not JSON.
  }
  return null;
}
