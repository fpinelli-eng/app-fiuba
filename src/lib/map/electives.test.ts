import { describe, expect, it } from "vitest";
import { electiveColumnShape, takenElectives } from "./electives";
import type { DisplayState, Subject } from "./model";

const subject = (id: number, kind: Subject["kind"] = "elective"): Subject => ({
  id,
  code: `E${id}`,
  name: `Electiva ${id}`,
  credits: 3,
  kind,
  category: kind === "orientation" ? "Orientación A" : "Materias Electivas",
  level: null,
  requiredCredits: null,
  requiresCbc: false,
  prerequisites: [],
  sort: id,
});

describe("takenElectives", () => {
  const states: Record<number, DisplayState> = {
    1: "in_progress",
    2: "enabled",
    3: "approved",
    4: "blocked",
    5: "final_pending",
    6: "approved",
    7: "in_progress",
  };
  const stateOf = (s: Subject) => states[s.id] ?? "blocked";

  it("deja solo las que tienen estado: aprobadas, final pendiente y cursando, en ese orden", () => {
    const groups = [{ items: [1, 2, 3, 4, 5, 6, 7].map((id) => subject(id)) }];
    expect(takenElectives(groups, stateOf).map((s) => s.id)).toEqual([3, 6, 5, 1, 7]);
  });

  it("dentro de cada estado respeta el orden del panel, grupo por grupo (orientaciones incluidas)", () => {
    const groups = [{ items: [subject(6), subject(1)] }, { items: [subject(3, "orientation"), subject(7, "orientation")] }];
    expect(takenElectives(groups, stateOf).map((s) => s.id)).toEqual([6, 3, 1, 7]);
  });

  it("no repite una materia que aparezca en dos grupos", () => {
    const groups = [{ items: [subject(3)] }, { items: [subject(3)] }];
    expect(takenElectives(groups, stateOf).map((s) => s.id)).toEqual([3]);
  });

  it("sin electivas con estado, la lista queda vacía (no hay columna)", () => {
    expect(takenElectives([{ items: [subject(2), subject(4)] }], stateOf)).toEqual([]);
    expect(takenElectives([], stateOf)).toEqual([]);
  });
});

describe("electiveColumnShape", () => {
  it("sin electivas no hay columna", () => {
    expect(electiveColumnShape(0, 7)).toEqual({ cols: 0, rows: 0 });
  });

  it("una columna mientras entren en las filas del mapa", () => {
    expect(electiveColumnShape(4, 7)).toEqual({ cols: 1, rows: 4 });
    expect(electiveColumnShape(7, 7)).toEqual({ cols: 1, rows: 7 });
  });

  it("dos subcolumnas cuando son más que las filas del mapa", () => {
    expect(electiveColumnShape(8, 7)).toEqual({ cols: 2, rows: 4 });
    expect(electiveColumnShape(15, 7)).toEqual({ cols: 2, rows: 8 });
  });

  it("con un mapa de una fila igual usa una columna para una sola electiva", () => {
    expect(electiveColumnShape(1, 0)).toEqual({ cols: 1, rows: 1 });
  });
});
