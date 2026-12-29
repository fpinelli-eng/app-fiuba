// The academic calendars of Novedades (data/calendario/*.json) against the official PDFs
// (www.fi.uba.ar/estudiantes/calendario-academico), and the migrations that loaded them in the
// database against the JSON.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

interface Row {
  title: string;
  starts_on: string;
  ends_on: string;
  sort: number;
}

const root = process.cwd();
const load = (calendar: string): Row[] => JSON.parse(readFileSync(join(root, `data/calendario/${calendar}.json`), "utf8"));
const datesIn = (rows: Row[]) => (title: string) => rows.filter((e) => e.title === title).map((e) => `${e.starts_on} ${e.ends_on}`);

describe("calendar 2026-2027", () => {
  const json = load("2026-2027");
  const datesOf = datesIn(json);

  // Read off the PDF, week by week (13 Nov 2026). The PDF marks weeks: each run goes from the
  // Monday of its first week to the Saturday of its last one.
  it("matches rows of the official PDF", () => {
    expect(json).toHaveLength(70);
    expect(datesOf("Período de Clases")).toEqual(["2026-03-09 2026-06-27", "2026-08-17 2026-12-05", "2027-03-08 2027-04-03"]);
    expect(datesOf("Evaluaciones Parciales - 1ra. recuperación")).toEqual(["2026-06-01 2026-06-20", "2026-11-09 2026-11-28"]);
    expect(datesOf("Evaluaciones Integradoras")).toEqual([
      "2026-02-02 2026-03-07",
      "2026-06-29 2026-08-15",
      "2026-12-07 2026-12-19",
      "2027-02-01 2027-03-06",
    ]);
    expect(datesOf("Inscripción para Cursar Asignaturas")).toEqual(["2026-02-23 2026-02-28", "2026-08-03 2026-08-08", "2027-02-22 2027-02-27"]);
    expect(datesOf("Inscripción para Cursos de Verano 2027")).toEqual(["2026-11-09 2026-11-14"]);
    expect(datesOf("Inicio de los Cursos de Verano")).toEqual(["2027-01-04 2027-02-27"]);
    expect(datesOf("Charla de Ingresantes")).toEqual(["2026-03-02 2026-03-07", "2026-08-10 2026-08-15", "2027-03-01 2027-03-06"]);
  });
});

describe("calendar 2027-2028", () => {
  const json = load("2027-2028");
  const datesOf = datesIn(json);

  // Calendario_Academico_2027_2028_9082ff4043.pdf, published on 28 Dec 2026.
  it("matches rows of the official PDF", () => {
    expect(json).toHaveLength(62);
    expect(datesOf("Período de Clases")).toEqual(["2027-03-08 2027-06-26", "2027-08-16 2027-12-04", "2028-03-06 2028-04-01"]);
    expect(datesOf("Evaluaciones Integradoras")).toEqual([
      "2027-02-01 2027-03-06",
      "2027-06-28 2027-08-14",
      "2027-12-06 2027-12-18",
      "2028-02-07 2028-03-04",
    ]);
    expect(datesOf("Inscripción para Cursar Asignaturas")).toEqual(["2027-02-22 2027-02-27", "2027-08-02 2027-08-07", "2028-02-21 2028-02-26"]);
    expect(datesOf("Inscripción para Cursos de Verano 2028")).toEqual(["2027-11-01 2027-11-06"]);
    expect(datesOf("Desarrollo de Cursos de Verano 2028")).toEqual(["2028-01-03 2028-02-26"]);
    expect(datesOf("Charla de Ingresantes")).toEqual(["2027-03-01 2027-03-06", "2027-08-09 2027-08-14", "2028-02-28 2028-03-04"]);
  });
});

describe.each([
  ["2026-2027", "20261102150000_news.sql"],
  ["2027-2028", "20261229120000_academic_calendar_2027_2028.sql"],
])("data of the calendar %s", (calendar, file) => {
  const json = load(calendar);

  it("every run is Monday to Saturday", () => {
    const weekday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
    expect(json.filter((e) => weekday(e.starts_on) !== 1 || weekday(e.ends_on) !== 6)).toEqual([]);
  });

  it("the migration loaded exactly the JSON", () => {
    const migration = readFileSync(join(root, "supabase/migrations", file), "utf8");
    const sql = (s: string) => s.replaceAll("'", "''");
    const rows = [...migration.matchAll(new RegExp(`\\('${calendar}', '((?:[^']|'')*)', '([\\d-]+)', '([\\d-]+)', (\\d+)\\)`, "g"))].map(
      ([, title, starts, ends, sort]) => `${title}|${starts}|${ends}|${sort}`,
    );
    expect(rows).toEqual(json.map((e) => `${sql(e.title)}|${e.starts_on}|${e.ends_on}|${e.sort}`));
  });
});
