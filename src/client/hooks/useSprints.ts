import { useCallback } from 'react';
import type { WeekResponse } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { sprintLabel, sprintShort } from '../lib/sprints.ts';

interface Deps {
  weekId: string;
  weekIds: string[];
  currentWeekId: string;
  weekNames: Record<string, string>;
  setWeekNames: (fn: (m: Record<string, string>) => Record<string, string>) => void;
  setWeek: (fn: (cur: WeekResponse | null) => WeekResponse | null) => void;
  showToast: (msg: string) => void;
  fail: (e: unknown) => void;
}

/** Nombres de los sprints ("Sprint 1", "SP1") y renombrado en línea. */
export function useSprints({ weekId, weekIds, currentWeekId, weekNames, setWeekNames, setWeek, showToast, fail }: Deps) {
  const sprintName = useCallback((id: string) => sprintLabel(id, weekNames, weekIds, currentWeekId), [weekNames, weekIds, currentWeekId]);
  const sprintTag = useCallback((id: string) => sprintShort(id, weekIds, currentWeekId), [weekIds, currentWeekId]);

  const renameWeek = useCallback(
    async (name: string): Promise<boolean> => {
      const clean = name.trim();
      const id = weekId;
      if (!clean || clean === weekNames[id]) return true;
      try {
        const w = await api.renameWeek(id, clean);
        const saved = w.week?.name ?? clean;
        setWeekNames((m) => ({ ...m, [id]: saved }));
        setWeek((cur) => (cur && cur.weekId === w.weekId ? w : cur));
        showToast(`Sprint renombrado: ${saved}`);
        return true;
      } catch (e) {
        fail(e);
        return false;
      }
    },
    [weekId, weekNames, setWeekNames, setWeek, showToast, fail],
  );

  return { sprintName, sprintTag, renameWeek };
}
