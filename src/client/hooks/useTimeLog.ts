import { useCallback } from 'react';
import { formatQuickAdd } from '../../shared/rules.ts';
import type { TaskDTO, UserDTO } from '../../shared/types.ts';
import { api } from '../lib/api.ts';

interface Deps {
  team: UserDTO[];
  upsertLocal: (t: TaskDTO) => void;
  flashSaved: () => void;
  showToast: (msg: string, opts?: { undo?: () => void }) => void;
  dismissToast: () => void;
  fail: (e: unknown) => void;
}

/** Registro de tiempo: se suma al acumulado y se puede corregir borrando registros. */
export function useTimeLog(deps: Deps) {
  const { team, upsertLocal, flashSaved, showToast, fail } = deps;
  /** Borra un registro de tiempo (corrección). */
  const deleteTimeEntry = useCallback(
    async (task: TaskDTO, entryId: number): Promise<TaskDTO | null> => {
      try {
        const t = await api.deleteTimeEntry(task.id, entryId);
        upsertLocal(t);
        flashSaved();
        return t;
      } catch (e) {
        fail(e);
        return null;
      }
    },
    [upsertLocal, flashSaved, fail],
  );

  /** Registra tiempo (se suma al acumulado). "Deshacer" borra ese mismo registro. */
  const logTime = useCallback(
    async (task: TaskDTO, userId: string, minutes: number, source: 'quick' | 'manual' = 'quick'): Promise<boolean> => {
      if (minutes <= 0) return false;
      try {
        const t = await api.addTime(task.id, userId, minutes, source);
        upsertLocal(t);
        flashSaved();
        const person = team.find((u) => u.id === userId);
        const undo = async (): Promise<void> => {
          const h = await api.timeHistory(t.id);
          const last = h.entries.find((e) => e.taskId === t.id && e.userId === userId && e.seconds === minutes * 60 && e.canDelete);
          if (last) await deleteTimeEntry(t, last.id);
          deps.dismissToast();
        };
        showToast(`Se registraron ${formatQuickAdd(minutes)} a ${person?.firstName ?? ''}`.trim(), { undo: () => void undo() });
        return true;
      } catch (e) {
        fail(e);
        return false;
      }
    },
    [team, upsertLocal, flashSaved, showToast, deleteTimeEntry, fail, deps],
  );
  return { deleteTimeEntry, logTime };
}
