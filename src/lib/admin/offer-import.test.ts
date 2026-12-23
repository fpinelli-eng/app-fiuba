import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { commissionKey, decisionFor, defaultElectiveCredits, detectCourseChanges, offeringKey, previewImport, roleKind, sameLead, siuDisplayName, teamOverlap, termFromPeriodo } from "./offer-import";

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf-8");
// Plan subjects as they would come from the database (ids are made up).
const plan = (file: string) =>
  (JSON.parse(read(`data/planes/${file}`)) as { materia: string }[]).map((m, i) => ({ id: i + 1, name: m.materia }));

describe("previewImport", () => {
  const industrialPlan = plan("industrial-2020.json");
  const industrial = previewImport(read("data/siu/industrial-2023_2C2026.txt"), industrialPlan, new Map());

  it("keeps the subjects of the plan and lists the rest as not in the plan", () => {
    expect(industrial.preview.format).toBe("detail");
    expect(industrial.preview.periodo).toBe("2026 - 2do Cuatrimestre");
    expect(industrial.preview.stats).toEqual({ subjects: 54, courses: 185, blocks: 423 });
    expect(industrial.preview.unmatched.map((u) => u.siuCode)).toContain("TA018"); // Tesis: not a subject of the map
    expect(industrial.preview.matched).toHaveLength(54);
    expect(industrial.drafts).toHaveLength(185);
  });

  it("builds offering rows with weekday, minutes and campus codes", () => {
    const draft = industrial.drafts.find((d) => d.siu_subject_code === "CB002" && d.practice === "A" && d.course_number === "01")!;
    expect(draft).toMatchObject({
      siu_subject_name: "ÁLGEBRA LINEAL",
      label: "Curso 1 · práctica A",
      modality: "Promoción",
      quota: 63,
      enrolled: 76,
    });
    expect(draft.subjectId).toBe(industrialPlan.find((s) => s.name === "Álgebra Lineal")!.id);
    expect(draft.blocks[0]).toEqual({
      weekday: 1,
      starts_at: 540,
      ends_at: 660,
      class_type: "Teórica",
      room: "403 - PC",
      campus: "PC",
      is_async: false,
    });
  });

  it("uses known SIU codes before names", () => {
    const fake = { id: 999, name: "Una materia con otro nombre" };
    const { preview } = previewImport(read("data/siu/industrial-2023_2C2026.txt"), [...industrialPlan, fake], new Map([["TA018", 999]]));
    expect(preview.matched.find((m) => m.siuCode === "TA018")?.subjectId).toBe(999);
  });

  it("reads the public table too", () => {
    const { preview, drafts } = previewImport(read("data/siu/civil_2C2026_tabla-publica.txt"), plan("civil-2020.json"), new Map());
    expect(preview.format).toBe("public-table");
    expect(preview.stats).toEqual({ subjects: 78, courses: 168, blocks: 352 });
    expect(drafts.every((d) => d.practice === null && d.modality === null)).toBe(true);
  });

  it("returns nothing for a text that is not from the SIU", () => {
    const { preview, drafts } = previewImport("hola", industrialPlan, new Map());
    expect(preview.format).toBeNull();
    expect(preview.stats).toEqual({ subjects: 0, courses: 0, blocks: 0 });
    expect(drafts).toEqual([]);
  });
});

describe("course identity helpers", () => {
  it("groups the practices of a commission", () => {
    const a = { siu_subject_code: "CB002", course_number: "01", label: "Curso 1 · práctica A" };
    const b = { siu_subject_code: "CB002", course_number: "01", label: "Curso 1 · práctica B" };
    expect(commissionKey(a)).toBe(commissionKey(b));
    expect(commissionKey({ ...a, course_number: "02" })).not.toBe(commissionKey(a));
  });

  it("identifies the same offering row when an offer is replaced", () => {
    const row = { siu_subject_code: "CB002", course_number: "01", practice: "A" };
    expect(offeringKey(row)).toBe(offeringKey({ ...row }));
    expect(offeringKey({ ...row, practice: "B" })).not.toBe(offeringKey(row));
    expect(offeringKey({ ...row, practice: null })).not.toBe(offeringKey(row));
    // A replaced text gives the same keys for the courses that did not change.
    const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf-8");
    const subjects = plan("industrial-2020.json");
    const first = previewImport(read("data/siu/industrial-2023_2C2026.txt"), subjects, new Map()).drafts.map(offeringKey);
    const again = previewImport(read("data/siu/industrial-2023_2C2026.txt"), subjects, new Map()).drafts.map(offeringKey);
    expect(new Set(first).size).toBe(first.length); // no two rows share a key
    expect(again).toEqual(first);
  });

  it("treats a surname and a full name as the same lead", () => {
    expect(sameLead("VARGAS", "VARGAS GABRIELA")).toBe(true);
    expect(sameLead("VARGAS GABRIELA", "VARGAS GABRIELA")).toBe(true);
    expect(sameLead("VARGAS", "VARGASSO")).toBe(false);
    expect(sameLead("", "VARGAS")).toBe(false);
  });

  it("reads the term from the SIU period", () => {
    expect(termFromPeriodo("2026 - 2do Cuatrimestre")).toEqual({ year: 2026, half: 2 });
    expect(termFromPeriodo("2027 - 1er Cuatrimestre")).toEqual({ year: 2027, half: 1 });
    expect(termFromPeriodo(null)).toBeNull();
  });
});

describe("detectCourseChanges", () => {
  const draft = (number: string, teachers: string[], practice: string | null = null) => ({
    subjectId: 7,
    siu_subject_code: "CB002",
    siu_subject_name: "ÁLGEBRA LINEAL",
    course_number: number,
    practice,
    label: practice ? `Curso ${Number(number)} · práctica ${practice}` : `Curso ${Number(number)}`,
    modality: null,
    teachers: teachers.map((nombre) => ({ nombre, rol: "" })),
    quota: null,
    enrolled: null,
    blocks: [],
  });
  const before = (courseId: number, number: string, teachers: string[], termId = "2026-2C") => ({
    courseId,
    termId,
    siuCode: "CB002",
    courseNumber: number,
    label: `Curso ${Number(number)}`,
    teachers: teachers.map((nombre) => ({ nombre })),
  });
  const names = new Map([[7, "Álgebra Lineal"]]);
  const detect = (drafts: ReturnType<typeof draft>[], previous: ReturnType<typeof before>[]) =>
    detectCourseChanges(drafts, previous, "2027-1C", names);

  it("asks nothing when number and lead teacher are the same (also surname vs full name)", () => {
    expect(detect([draft("01", ["VARGAS"])], [before(10, "01", ["VARGAS GABRIELA", "TORLASCO ANA"])])).toEqual([]);
  });

  it("asks nothing for a subject never offered before", () => {
    expect(detect([draft("01", ["VARGAS"])], [])).toEqual([]);
  });

  it("suggests the same course when the lead changes but a teacher stays", () => {
    const [c] = detect([draft("01", ["TORLASCO ANA", "JALIFE MICAELA"])], [before(10, "01", ["VARGAS GABRIELA", "TORLASCO ANA"])]);
    expect(c).toMatchObject({ key: "CB002|01", subjectName: "Álgebra Lineal", label: "Curso 1", suggestion: { kind: "same", courseId: 10 } });
    expect(c.reason).toMatch(/^Cambió el titular/);
    expect(c.candidates.map((x) => x.courseId)).toEqual([10]);
  });

  it("suggests a new course when the lead and every teacher change", () => {
    const [c] = detect([draft("01", ["PEREZ JUAN"])], [before(10, "01", ["VARGAS GABRIELA"])]);
    expect(c.suggestion).toEqual({ kind: "new" });
    expect(c.candidates.map((x) => x.courseId)).toEqual([10]); // still offered
  });

  it("follows the lead teacher when the number changes", () => {
    const [c] = detect([draft("05", ["VARGAS"])], [before(10, "01", ["VARGAS GABRIELA"]), before(11, "02", ["LOPEZ"])]);
    expect(c.reason).toBe("Cambió el número: antes Curso 1");
    expect(c.suggestion).toEqual({ kind: "same", courseId: 10 });
  });

  it("lists new courses, offering earlier ones that share a teacher", () => {
    const [shared] = detect([draft("07", ["NUEVO", "TORLASCO"])], [before(10, "01", ["VARGAS", "TORLASCO ANA"])]);
    expect(shared).toMatchObject({ reason: "Curso nuevo que comparte docentes con uno anterior", suggestion: { kind: "new" } });
    expect(shared.candidates.map((x) => x.courseId)).toEqual([10]);
    const [alone] = detect([draft("08", ["NADIE"])], [before(10, "01", ["VARGAS"])]);
    expect(alone).toMatchObject({ reason: "Curso nuevo", candidates: [] });
  });

  it("compares with the latest earlier term only, once per commission", () => {
    const changes = detect(
      [draft("01", ["TORLASCO"], "A"), draft("01", ["TORLASCO"], "B")],
      [before(9, "01", ["TORLASCO"], "2026-1C"), before(10, "01", ["VARGAS", "TORLASCO"])],
    );
    expect(changes).toHaveLength(1);
    expect(changes[0].suggestion).toEqual({ kind: "same", courseId: 10 });
    expect(changes[0].candidates.every((c) => c.term === "2C 2026")).toBe(true);
  });

  // With the "detalle" format every teacher comes with a role: professors weigh 3, JTP 2, assistants 1.
  const withRoles = (list: [string, string][]) => list.map(([nombre, rol]) => ({ nombre, rol }));
  const roleDraft = (number: string, team: [string, string][]) => ({ ...draft(number, []), teachers: withRoles(team) });
  const roleBefore = (courseId: number, number: string, team: [string, string][]) => ({ ...before(courseId, number, []), teachers: withRoles(team) });
  const oldTeam: [string, string][] = [
    ["VARGAS GABRIELA", "Profesor/a Adjunto/a"],
    ["LOPEZ ANA", "Jefe/a Trabajos Practicos"],
    ["DIAZ LUIS", "Jefe/a Trabajos Practicos"],
    ["TORLASCO ANA", "Ayudante 1ro/a"],
  ];

  it("suggests a new course when the lead and the JTP change and only an assistant stays", () => {
    const [c] = detect(
      [roleDraft("01", [["PEREZ JUAN", "Profesor/a Adjunto/a"], ["GOMEZ EVA", "JTP"], ["TORLASCO ANA", "Ayudante 1ro/a"]])],
      [roleBefore(10, "01", oldTeam)],
    );
    expect(c.suggestion).toEqual({ kind: "new" });
    expect(c.reason).toBe("Cambió el titular: antes Vargas · siguen 1 ayudante de 4 docentes");
    expect(c.candidates.map((x) => x.courseId)).toEqual([10]);
  });

  it("suggests the same course when the lead changes but the JTP stay", () => {
    const [c] = detect(
      [roleDraft("01", [["PEREZ JUAN", "Profesor/a Adjunto/a"], ["LOPEZ ANA", "Jefe/a Trabajos Practicos"], ["DIAZ LUIS", "Jefe/a Trabajos Practicos"]])],
      [roleBefore(10, "01", oldTeam)],
    );
    expect(c.suggestion).toEqual({ kind: "same", courseId: 10 });
    expect(c.reason).toBe("Cambió el titular: antes Vargas · siguen 2 JTP de 4 docentes");
  });

  it("follows a team that moved to another number with another lead", () => {
    const [c] = detect(
      [roleDraft("09", [["NUEVO JOSE", "Profesor/a Titular/a"], ["LOPEZ ANA", "JTP"], ["DIAZ LUIS", "JTP"], ["TORLASCO ANA", "Ayudante 1ro/a"]])],
      [roleBefore(10, "01", oldTeam)],
    );
    expect(c.suggestion).toEqual({ kind: "same", courseId: 10 });
    expect(c.reason).toBe("Curso nuevo con el equipo de Curso 1 · siguen 2 JTP y 1 ayudante de 4 docentes");
  });

  it("keeps the old rule when the earlier offer has no roles (public table)", () => {
    const [c] = detect([roleDraft("01", [["PEREZ JUAN", "Profesor/a Adjunto/a"], ["TORLASCO ANA", "Ayudante 1ro/a"]])], [before(10, "01", ["VARGAS", "TORLASCO"])]);
    expect(c.suggestion).toEqual({ kind: "same", courseId: 10 });
    expect(c.reason).toBe("Cambió el titular: antes Vargas");
  });

  it("uses the admin's decision over the suggestion", () => {
    const changes = detect([draft("01", ["PEREZ"])], [before(10, "01", ["VARGAS"])]);
    expect(decisionFor({ changes }, "CB002|01")).toEqual({ kind: "new" });
    expect(decisionFor({ changes, decisions: { "CB002|01": { kind: "same", courseId: 10 } } }, "CB002|01")).toEqual({ kind: "same", courseId: 10 });
    expect(decisionFor({ changes }, "otra")).toBeNull();
  });
});

describe("electives added from the offer", () => {
  it("writes the SIU name like the plans", () => {
    expect(siuDisplayName("TALLER DE PROGRAMACION II")).toBe("Taller de Programacion II");
    expect(siuDisplayName("  GESTION DE LA CALIDAD Y AMBIENTE ")).toBe("Gestion de la Calidad y Ambiente");
    expect(siuDisplayName("INTRODUCCIÓN A LA INGENIERÍA IV")).toBe("Introducción a la Ingeniería IV");
  });

  it("matches a subject added from the offer as a plan subject", () => {
    const text = read("data/siu/industrial-2023_2C2026.txt");
    const industrialPlan = plan("industrial-2020.json");
    const before = previewImport(text, industrialPlan, new Map());
    const u = before.preview.unmatched[0];
    const added = { id: 9999, name: siuDisplayName(u.siuName) };
    const after = previewImport(text, [...industrialPlan, added], new Map([[u.siuCode, added.id]]));
    expect(after.preview.unmatched.some((x) => x.siuCode === u.siuCode)).toBe(false);
    expect(after.preview.matched).toContainEqual(expect.objectContaining({ siuCode: u.siuCode, subjectId: 9999 }));
    expect(after.drafts.filter((d) => d.subjectId === 9999)).toHaveLength(u.courses);
  });

  it("suggests the most common credits of the plan electives", () => {
    expect(defaultElectiveCredits([6, 4, 6, 3, 6, 4])).toBe(6);
    expect(defaultElectiveCredits([3, 6])).toBe(3);
    expect(defaultElectiveCredits([])).toBe(4);
    expect(defaultElectiveCredits([0, 0])).toBe(4);
  });
});

describe("previewImport with texts that used to break the publication", () => {
  const T = "\t";
  const course = (name: string, day: string, extra = "") =>
    [`Comisión: ${name}`, "Turno: Sin definir", "Cupo / insc.: 30 / 0", "Instancias: Regularidad", extra, `Tipo de clase${T}Día${T}Horario${T}Aula`, `Teórico${T}${day}${T}19:00 a 22:00${T}L7-PC`]
      .filter(Boolean)
      .join("\n");
  const subjects = [{ id: 1, name: "Higiene y Seguridad" }, { id: 2, name: "Señales y Sistemas" }];

  it("reads only the first term when a second listing (Cursos de Verano) is pasted after it", () => {
    const text = [
      "Período lectivo: 2026 - 2do Cuatrimestre",
      "Actividad: HIGIENE Y SEGURIDAD (TC003)",
      course("CURSO 01 - RIZZO / CHENLO", "Martes"),
      "Período lectivo: 2026 - Cursos de Verano 2026-2027",
      "Actividad: HIGIENE Y SEGURIDAD (TC003)",
      course("CURSO 01 - RIZZO", "Lunes"),
    ].join("\n");
    const { preview, drafts } = previewImport(text, subjects, new Map());
    expect(preview.periodo).toBe("2026 - 2do Cuatrimestre");
    expect(drafts.map((d) => [d.course_number, d.blocks[0].weekday])).toEqual([["01", 2]]);
    expect(preview.warnings.some((w) => w.includes("Cursos de Verano"))).toBe(true);
  });

  it("skips the extra-seat copies of practices (CURSO 01i A) and never repeats a row", () => {
    const sub = (name: string, day: string) =>
      [`Subcomisión: ${name}`, "Cupo / insc.: 10 / 0", `Tipo de clase${T}Día${T}Horario${T}Aula`, `Práctica${T}${day}${T}16:00 a 19:00${T}L15 - PC`].join("\n");
    const text = [
      "Período lectivo: 2026 - 2do Cuatrimestre",
      "Actividad: SEÑALES Y SISTEMAS (TB065)",
      "Comisión: CURSO 01 - ARINI",
      "Turno: Sin definir",
      sub("CURSO 01A - ARINI / CALDENTEY", "Martes"),
      sub("CURSO 01B - ARINI / SAR", "Miércoles"),
      sub("CURSO 01 - ARINI", "Lunes"),
      sub("CURSO 01i A- ARINI / CALDENTEY", "Martes"),
      sub("CURSO 01i B - ARINI / SAR", "Miércoles"),
      "Actividad: HIGIENE Y SEGURIDAD (TC003)",
      course("CURSO 01 - RIZZO", "Martes"),
      "Actividad: HIGIENE Y SEGURIDAD (TC003)",
      course("CURSO 01 - OTRO", "Jueves"),
    ].join("\n");
    const { drafts, preview } = previewImport(text, subjects, new Map());
    const keys = drafts.map(offeringKey);
    expect(keys).toEqual(["TB065|01|A", "TB065|01|B", "TC003|01|"]);
    expect(new Set(keys).size).toBe(keys.length);
    expect(preview.warnings.some((w) => w.startsWith("curso repetido"))).toBe(true);
  });
});

describe("teaching roles", () => {
  it("reads the SIU roles", () => {
    expect(roleKind("Profesor/a Adjunto/a")).toBe("profesor");
    expect(roleKind("Profesor/a Titular/a")).toBe("profesor");
    expect(roleKind("Titular")).toBe("profesor");
    expect(roleKind("Coordinador/a")).toBe("profesor");
    expect(roleKind("Jefe/a Trabajos Practicos")).toBe("jtp");
    expect(roleKind("JTP")).toBe("jtp");
    expect(roleKind("Ayudante 2do/a ad-honorem")).toBe("ayudante");
    expect(roleKind("Ayudante de 1ra")).toBe("ayudante");
    expect(roleKind("")).toBeNull();
    expect(roleKind(undefined)).toBeNull();
  });

  it("weighs what stays of the earlier team", () => {
    const team = [
      { nombre: "A", rol: "Profesor/a Adjunto/a" },
      { nombre: "B", rol: "JTP" },
      { nombre: "C", rol: "Ayudante 1ro/a" },
      { nombre: "C", rol: "Ayudante 1ro/a" }, // repeated in another practice
    ];
    expect(teamOverlap(team, [{ nombre: "A", rol: "Profesor/a Adjunto/a" }])).toMatchObject({ known: true, share: 0.5, kept: "1 profesor", before: 3 });
    expect(teamOverlap(team, [{ nombre: "C", rol: "Ayudante 1ro/a" }]).share).toBeCloseTo(1 / 6);
    expect(teamOverlap(team, [{ nombre: "Z", rol: "JTP" }])).toMatchObject({ share: 0, kept: "ninguno" });
    expect(teamOverlap([{ nombre: "A" }], [{ nombre: "A" }]).known).toBe(false);
  });
});
