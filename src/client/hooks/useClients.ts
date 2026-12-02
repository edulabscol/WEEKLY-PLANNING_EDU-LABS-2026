import { useCallback, useState } from 'react';
import type { ClientDTO, TaskDTO } from '../../shared/types.ts';
import { api } from '../lib/api.ts';

const byName = (a: ClientDTO, b: ClientDTO): number => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });

/** Catálogo de clientes del equipo (para el selector de la tarea, el panel de clientes y la gráfica). */
export function useClients(initial: ClientDTO[], showToast: (msg: string) => void, fail: (e: unknown) => void) {
  const [clients, setSorted] = useState<ClientDTO[]>(() => initial.slice().sort(byName));
  const setClients = useCallback((list: ClientDTO[]) => setSorted(list.slice().sort(byName)), []);

  const clientName = useCallback(
    (t: Pick<TaskDTO, 'clientId' | 'project'>): string => {
      if (t.clientId) return clients.find((c) => c.id === t.clientId)?.name ?? t.project;
      return t.project;
    },
    [clients],
  );

  const createClient = useCallback(
    async (name: string): Promise<ClientDTO | null> => {
      try {
        const c = await api.createClient(name.trim());
        setSorted((list) => [...list.filter((x) => x.id !== c.id), c].sort(byName));
        showToast(`Cliente agregado: ${c.name}`);
        return c;
      } catch (e) {
        fail(e);
        return null;
      }
    },
    [showToast, fail],
  );

  const updateClient = useCallback(
    async (id: string, body: { name?: string; active?: boolean }): Promise<ClientDTO | null> => {
      try {
        const c = await api.updateClient(id, body);
        setSorted((list) => list.map((x) => (x.id === c.id ? c : x)).sort(byName));
        showToast(body.active === false ? `Cliente archivado: ${c.name}` : body.active === true ? `Cliente restaurado: ${c.name}` : `Cliente actualizado: ${c.name}`);
        return c;
      } catch (e) {
        fail(e);
        return null;
      }
    },
    [showToast, fail],
  );

  return { clients, setClients, clientName, createClient, updateClient };
}
