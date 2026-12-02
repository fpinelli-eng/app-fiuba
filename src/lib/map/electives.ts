// Columna "Electivas" del mapa de escritorio: las electivas que el alumno ya tiene (aprobadas,
// con final pendiente o cursando) van al final del mapa, después del último cuatrimestre, con las
// mismas tarjetas que las obligatorias. Lógica pura: sin React ni base de datos.

import type { DisplayState, Subject } from "./model";

/** Orden de la columna: aprobadas, después final pendiente, después cursando. */
const TAKEN_ORDER: Partial<Record<DisplayState, number>> = { approved: 0, final_pending: 1, in_progress: 2 };

/**
 * Electivas (las de orientación incluidas, como en el panel) con estado propio, en el orden de la
 * columna: por estado y, dentro de cada estado, en el orden del panel de electivas. Las habilitadas
 * y bloqueadas no van (se buscan en el panel).
 */
export function takenElectives(groups: { items: Subject[] }[], stateOf: (s: Subject) => DisplayState): Subject[] {
  const seen = new Set<number>();
  const taken: { s: Subject; rank: number; i: number }[] = [];
  groups
    .flatMap((g) => g.items)
    .forEach((s, i) => {
      if (seen.has(s.id)) return;
      seen.add(s.id);
      const rank = TAKEN_ORDER[stateOf(s)];
      if (rank !== undefined) taken.push({ s, rank, i });
    });
  return taken.sort((a, b) => a.rank - b.rank || a.i - b.i).map((t) => t.s);
}

export interface ElectiveColumnShape {
  /** Subcolumnas que ocupa (0 sin electivas: no hay columna). */
  cols: number;
  /** Filas de la subcolumna más alta. */
  rows: number;
}

/**
 * Cómo se acomodan `count` electivas al lado de un mapa de `baseRows` filas: una columna mientras
 * entren sin agregar filas; si son más, dos subcolumnas (llenando la primera de arriba abajo), así
 * el mapa no se estira a lo alto por las electivas.
 */
export function electiveColumnShape(count: number, baseRows: number): ElectiveColumnShape {
  const n = Math.max(0, Math.floor(count));
  if (n === 0) return { cols: 0, rows: 0 };
  if (n <= Math.max(1, baseRows)) return { cols: 1, rows: n };
  return { cols: 2, rows: Math.ceil(n / 2) };
}
