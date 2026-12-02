import { useEffect, useState } from 'react';
import { formatSeconds } from '../../shared/rules.ts';
import type { TaskDTO, TimeEntryDTO, TimeSource } from '../../shared/types.ts';
import type { Planner } from '../hooks/usePlanner.ts';
import { api } from '../lib/api.ts';
import { personFor } from '../lib/taskView.ts';
import { Avatar, C, LEXEND, Modal, secondaryBtn, Spinner } from './ui.tsx';

const SOURCE_LABELS: Record<TimeSource, string> = {
  timer: 'Cronómetro',
  quick: 'Registro rápido',
  manual: 'Registro manual',
  adjust: 'Ajuste',
  seed: 'Registro inicial',
};

const dayFmt = new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('es-CO', { hour: 'numeric', minute: '2-digit' });

/** Horas con signo: los ajustes pueden ser negativos. */
function signed(seconds: number): string {
  return `${seconds < 0 ? '−' : '+'}${formatSeconds(Math.abs(seconds))}`;
}

/** Historial de tiempo registrado en la tarea, sumando los sprints por los que ha pasado. */
export function TimeHistoryModal({ p, task, onClose }: { p: Planner; task: TaskDTO; onClose: () => void }) {
  const [entries, setEntries] = useState<TimeEntryDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  // Se recarga cuando cambia el tiempo de la tarea (nuevo registro, cronómetro detenido o borrado).
  const stamp = `${task.id}|${task.updatedAt}|${task.assignees.map((a) => a.realSeconds).join(',')}`;

  useEffect(() => {
    let cancelled = false;
    api
      .timeHistory(task.id)
      .then((h) => !cancelled && setEntries(h.entries))
      .catch(() => !cancelled && setError('No se pudo cargar el historial.'));
    return () => {
      cancelled = true;
    };
  }, [stamp]);

  const all = entries ?? [];
  const shown = who ? all.filter((e) => e.userId === who) : all;
  const total = all.reduce((x, e) => x + e.seconds, 0);
  const people = [...new Set(all.map((e) => e.userId))].map((id) => ({ id, seconds: all.filter((e) => e.userId === id).reduce((x, e) => x + e.seconds, 0) }));
  const sprints = [...new Set(all.map((e) => e.weekId))].map((w) => ({ w, seconds: all.filter((e) => e.weekId === w).reduce((x, e) => x + e.seconds, 0) }));

  // Agrupado por día, del más reciente al más antiguo.
  const days: Array<{ day: string; items: TimeEntryDTO[]; seconds: number }> = [];
  for (const e of shown) {
    const day = dayFmt.format(new Date(e.createdAt));
    const g = days[days.length - 1];
    if (g && g.day === day) {
      g.items.push(e);
      g.seconds += e.seconds;
    } else days.push({ day, items: [e], seconds: e.seconds });
  }

  const remove = async (e: TimeEntryDTO): Promise<void> => {
    setConfirm(null);
    const t = await p.deleteTimeEntry(task, e.id);
    if (t) {
      setEntries((list) => (list ?? []).filter((x) => x.id !== e.id));
      p.showToast(`Registro borrado: ${signed(e.seconds)}`);
    }
  };

  return (
    <Modal onClose={onClose} labelledBy="history-title" maxWidth={600} closeOnEsc>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id="history-title" style={{ fontFamily: LEXEND, fontWeight: 600, fontSize: 19, margin: 0 }}>
            Historial de tiempo
          </h2>
          <div style={{ color: C.muted, fontSize: 13, marginTop: 2, overflowWrap: 'anywhere' }}>{task.name || 'Sin título'}</div>
        </div>
        <button onClick={onClose} aria-label="Cerrar" style={{ width: 36, height: 36, borderRadius: 10, border: 0, background: C.soft, fontSize: 18, cursor: 'pointer', color: C.ink2, flex: 'none' }}>
          ×
        </button>
      </div>

      {!entries && !error && (
        <div style={{ marginTop: 16 }}>
          <Spinner label="Cargando historial…" />
        </div>
      )}
      {error && (
        <div role="alert" style={{ marginTop: 16, color: C.pinkDark, fontWeight: 700 }}>
          {error}
        </div>
      )}

      {entries && (
        <>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
            <div style={{ background: '#F1E9F7', borderRadius: 12, padding: '10px 14px', minWidth: 150 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: C.purple }}>Total acumulado</div>
              <div data-testid="history-total" style={{ fontFamily: LEXEND, fontWeight: 600, fontSize: 24, fontVariantNumeric: 'tabular-nums' }}>
                {formatSeconds(total)}
              </div>
            </div>
            {sprints.length > 1 && (
              <div style={{ background: C.soft, borderRadius: 12, padding: '10px 14px', fontSize: 12, color: C.ink2, display: 'flex', flexDirection: 'column', gap: 2, justifyContent: 'center' }}>
                {sprints.map((s) => (
                  <span key={s.w} style={{ fontVariantNumeric: 'tabular-nums' }}>
                    <b>{p.sprintName(s.w)}</b>: {formatSeconds(s.seconds)}
                  </span>
                ))}
              </div>
            )}
          </div>

          {people.length > 1 && (
            <div role="group" aria-label="Filtrar por persona" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 14 }}>
              {[{ id: null as string | null, seconds: total }, ...people].map((x) => {
                const on = who === x.id;
                const person = x.id ? personFor(x.id, p.team) : null;
                return (
                  <button
                    key={x.id ?? 'all'}
                    aria-pressed={on}
                    onClick={() => setWho(x.id)}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, border: `1px solid ${on ? C.purple : C.line}`, background: on ? C.purple : '#fff', color: on ? '#fff' : C.ink2, borderRadius: 999, padding: person ? '3px 10px 3px 3px' : '5px 12px', fontSize: 12, fontWeight: 800, cursor: 'pointer' }}
                  >
                    {person && <Avatar user={person} size={22} ring={false} decorative />}
                    {person ? person.firstName : 'Todos'} · {formatSeconds(x.seconds)}
                  </button>
                );
              })}
            </div>
          )}

          {!all.length && <p style={{ color: C.muted, marginTop: 16 }}>Aún no hay tiempo registrado en esta tarea.</p>}

          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {days.map((g) => (
              <section key={g.day} aria-label={g.day}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 12, fontWeight: 800, color: C.muted, textTransform: 'uppercase', letterSpacing: '.05em', padding: '0 2px 6px' }}>
                  <span style={{ flex: 1 }}>{g.day}</span>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatSeconds(g.seconds)}</span>
                </div>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, border: `1px solid ${C.line}`, borderRadius: 12, overflow: 'hidden' }}>
                  {g.items.map((e, i) => {
                    const person = personFor(e.userId, p.team);
                    return (
                      <li key={e.id} data-testid="history-entry" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderTop: i ? `1px solid ${C.line2}` : undefined, flexWrap: 'wrap' }}>
                        <Avatar user={person} size={26} ring={false} decorative />
                        <div style={{ flex: 1, minWidth: 140 }}>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>{person.name}</div>
                          <div style={{ fontSize: 12, color: C.muted }}>
                            {timeFmt.format(new Date(e.createdAt))} · {SOURCE_LABELS[e.source]} · <span title={p.sprintName(e.weekId)}>{p.sprintTag(e.weekId)}</span>
                          </div>
                        </div>
                        <span style={{ fontFamily: LEXEND, fontWeight: 600, fontSize: 15, fontVariantNumeric: 'tabular-nums', color: e.seconds < 0 ? C.pinkDark : C.ink }}>{signed(e.seconds)}</span>
                        {e.canDelete &&
                          (confirm === e.id ? (
                            <span style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
                              ¿Borrar?
                              <button onClick={() => void remove(e)} style={{ ...secondaryBtn, padding: '4px 10px', fontSize: 12, color: C.pinkDark, borderColor: '#F6C9D8' }}>
                                Sí, borrar
                              </button>
                              <button onClick={() => setConfirm(null)} style={{ ...secondaryBtn, padding: '4px 10px', fontSize: 12 }}>
                                No
                              </button>
                            </span>
                          ) : (
                            <button
                              onClick={() => setConfirm(e.id)}
                              aria-label={`Borrar registro de ${signed(e.seconds)} de ${person.firstName}`}
                              title="Borrar este registro (corrección)"
                              style={{ border: 0, background: 'transparent', color: C.muted2, fontSize: 16, cursor: 'pointer', width: 28 }}
                            >
                              ×
                            </button>
                          ))}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          {all.some((e) => !e.canDelete && e.taskId !== task.id) && (
            <p style={{ fontSize: 12, color: C.muted, marginTop: 12 }}>Los registros de sprints anteriores se corrigen desde ese sprint.</p>
          )}
        </>
      )}
    </Modal>
  );
}
