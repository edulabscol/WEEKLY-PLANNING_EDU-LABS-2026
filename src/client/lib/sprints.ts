import { addWeeks, compareWeekIds, weekNumber } from '../../shared/weeks.ts';

/** Semanas entre a y b (b posterior a a). */
function weeksBetween(a: string, b: string): number {
  let n = 0;
  let w = a;
  while (compareWeekIds(w, b) < 0 && n < 520) {
    w = addWeeks(w, 1);
    n++;
  }
  return n;
}

/**
 * Número que recibirá una semana sin sprint si los sprints se crean en orden, o null si ya no se
 * puede crear. Si la semana actual es posterior al último sprint, las semanas intermedias se omiten
 * (se crea directamente la actual), igual que en el servidor.
 */
function predictedNumber(weekId: string, weekIds: readonly string[], currentWeekId: string | undefined): number | null {
  const last = weekIds[weekIds.length - 1];
  if (!last) return currentWeekId && compareWeekIds(weekId, currentWeekId) < 0 ? null : weekIds.length + (currentWeekId ? Math.max(weeksBetween(currentWeekId, weekId), 0) : 0);
  if (compareWeekIds(weekId, last) <= 0) return null;
  // Base: el último sprint o, si la semana actual va más adelante, la semana anterior a la actual.
  let base = last;
  if (currentWeekId && compareWeekIds(currentWeekId, last) > 0) {
    if (compareWeekIds(weekId, currentWeekId) < 0) return null;
    base = addWeeks(currentWeekId, -1);
  }
  return weekIds.length - 1 + weeksBetween(base, weekId);
}

/**
 * Nombre visible de una semana: el de su sprint si ya tiene tablero; si es posterior, el número que
 * recibirá al crearse ("Sprint N"); si no, "Semana N".
 */
export function sprintLabel(weekId: string, names: Readonly<Record<string, string>>, weekIds: readonly string[], currentWeekId?: string): string {
  const named = names[weekId];
  if (named) return named;
  const n = predictedNumber(weekId, weekIds, currentWeekId);
  return n === null ? `Semana ${weekNumber(weekId)}` : `Sprint ${n}`;
}

/** Etiqueta corta del sprint para el historial de una tarea: "SP0", "SP1"… (número de orden del sprint). */
export function sprintShort(weekId: string, weekIds: readonly string[], currentWeekId?: string): string {
  const i = weekIds.indexOf(weekId);
  if (i >= 0) return `SP${i}`;
  const n = predictedNumber(weekId, weekIds, currentWeekId);
  return n === null ? `S${weekNumber(weekId)}` : `SP${n}`;
}
