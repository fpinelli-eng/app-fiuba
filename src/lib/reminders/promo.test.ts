import { describe, expect, it } from "vitest";
import type { ExamSubjectView, ExamTableView } from "../exams/types";
import type { ExamReminderView } from "./model";
import { addDays, dismissalActive, formatDayMonth, nextReminder, parseDismissal, recordarmePromo, soonestOpening } from "./promo";

const NOW = "2026-11-20T12:00";

const table = (id: number, enrollFrom: string | null, enrollTo: string | null): ExamTableView => ({
  id,
  code: "CB002",
  name: `MESA ${id}`,
  date: "2026-12-09",
  kind: "Regular",
  enrollFrom,
  enrollTo,
  startTime: null,
  endTime: null,
  room: null,
  dropUntil: null,
  teachers: null,
});

const subject = (name: string, tables: ExamTableView[]): ExamSubjectView => ({ key: name, name, code: "CB002", tables });

const reminder = (planId: string, enrollFrom: string | null): ExamReminderView => ({
  id: 1,
  planId,
  code: "CB002",
  name: "MESA 01",
  kind: "Regular",
  date: "2026-12-09",
  subjectName: "Análisis Matemático II",
  startTime: null,
  enrollFrom,
  enrollTo: "2026-12-05T23:59",
});

const pending = [
  subject("Física II", [table(1, "2026-11-28T00:00", "2026-12-02T23:59")]),
  subject("Análisis Matemático II", [table(2, "2026-11-24T10:00", "2026-11-28T23:59"), table(3, "2026-12-01T00:00", "2026-12-05T23:59")]),
  // Already open: nothing to remind.
  subject("Química", [table(4, "2026-11-18T00:00", "2026-11-25T23:59")]),
];

describe("soonest opening", () => {
  it("picks the soonest table still to open among the pending finals", () => {
    expect(soonestOpening(pending, NOW)).toEqual({ subjectName: "Análisis Matemático II", from: "2026-11-24T10:00", moreSubjects: 1 });
  });

  it("is null when nothing is still to open", () => {
    expect(soonestOpening([pending[2]], NOW)).toBeNull();
    expect(soonestOpening([subject("Sin fechas", [table(5, null, null)])], NOW)).toBeNull();
  });
});

describe("next reminder", () => {
  it("is the soonest opening still ahead, of the plan", () => {
    const list = [reminder("p", "2026-11-18T00:00"), reminder("p", "2026-12-01T00:00"), reminder("p", "2026-11-26T00:00"), reminder("otro", "2026-11-21T00:00")];
    expect(nextReminder(list, "p", NOW)).toBe("2026-11-26T00:00");
  });

  it("is null when every one already opened", () => {
    expect(nextReminder([reminder("p", "2026-11-18T00:00"), reminder("p", null)], "p", NOW)).toBeNull();
  });
});

describe("what Finales shows", () => {
  const base = { planId: "p", pending, now: NOW, dismissal: null };

  it("shows nothing while the database does not have the reminders", () => {
    expect(recordarmePromo({ ...base, reminders: null })).toEqual({ kind: "none" });
  });

  it("shows the status line with reminders of the plan", () => {
    expect(recordarmePromo({ ...base, reminders: [reminder("p", "2026-11-26T00:00"), reminder("p", "2026-12-01T00:00")] })).toEqual({
      kind: "status",
      count: 2,
      next: "2026-11-26T00:00",
    });
  });

  it("shows the card without reminders and a pending final still to open", () => {
    expect(recordarmePromo({ ...base, reminders: [reminder("otro", "2026-11-26T00:00")] })).toMatchObject({
      kind: "card",
      soonest: { subjectName: "Análisis Matemático II" },
    });
  });

  it("shows nothing when no pending final has a table still to open", () => {
    expect(recordarmePromo({ ...base, pending: [pending[2]], reminders: [] })).toEqual({ kind: "none" });
  });

  it("hides the card after 'Ahora no'", () => {
    expect(recordarmePromo({ ...base, reminders: [], dismissal: { at: NOW, from: "2026-11-24T10:00" } })).toEqual({ kind: "none" });
  });
});

describe("'Ahora no'", () => {
  const dismissal = { at: "2026-11-20T12:00", from: "2026-11-24T10:00" };

  it("holds during the same exam period", () => {
    expect(dismissalActive(dismissal, "2026-12-01T00:00", "2026-12-01T09:00")).toBe(true);
  });

  it("ends after four weeks", () => {
    expect(dismissalActive(dismissal, "2026-12-20T00:00", "2026-12-18T12:00")).toBe(false);
  });

  it("ends when the next opening is of another exam period", () => {
    expect(dismissalActive(dismissal, "2027-02-02T00:00", "2026-11-30T12:00")).toBe(false);
  });

  it("reads only what it wrote", () => {
    expect(parseDismissal(JSON.stringify(dismissal))).toEqual(dismissal);
    expect(parseDismissal("cerrado")).toBeNull();
    expect(parseDismissal('{"at":1}')).toBeNull();
    expect(parseDismissal(null)).toBeNull();
  });
});

describe("dates", () => {
  it("adds days across months and years", () => {
    expect(addDays("2026-12-20T12:00", 28)).toBe("2027-01-17T12:00");
  });

  it("formats day and month", () => {
    expect(formatDayMonth("2026-11-24T10:00")).toBe("24/11");
  });
});
