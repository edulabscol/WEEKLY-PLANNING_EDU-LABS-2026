import { useState, type KeyboardEvent } from 'react';
import { PLAN_AHEAD_WEEKS, priorityMeta, statusMeta } from '../../shared/constants.ts';
import { estimateMinutes, formatMinutes } from '../../shared/rules.ts';
import type { TaskDTO } from '../../shared/types.ts';
import { weekNumber } from '../../shared/weeks.ts';
import type { Planner } from '../hooks/usePlanner.ts';
import { personFor } from '../lib/taskView.ts';
import { Avatar, C, LEXEND, primaryBtn, secondaryBtn } from './ui.tsx';

export function EmptyWeek({ p }: { p: Planner }) {
  const w = p.week;
  if (!w) return null;
  const name = p.sprintName(w.weekId);
  const prev = w.previous;
  const pending = prev?.pending ?? [];
  const prevName = prev ? p.sprintName(prev.weekId) : '';
  const drafts = w.tasks;
  const planning = w.canPlan || drafts.length > 0;
  return (
    <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start', marginTop: 24 }}>
      {planning && <DraftBoard p={p} name={name} drafts={drafts} canAdd={w.canPlan} />}
      <div style={{ background: '#fff', border: `1px solid ${C.line}`, borderRadius: 16, padding: 32, flex: planning ? '1 1 360px' : undefined, maxWidth: 640, animation: 'elin .3s ease' }}>
        <h3 style={{ fontFamily: LEXEND, fontSize: 22, fontWeight: 600, margin: 0 }}>
          {name} aún no tiene tablero <span style={{ color: C.muted, fontWeight: 400, fontSize: 16 }}>(semana {weekNumber(w.weekId)})</span>
        </h3>
        {w.canCreate ? (
          <>
            <p style={{ color: C.ink2, lineHeight: 1.55, margin: '8px 0 20px' }}>
              {pending.length
                ? `Al crearlo se traerán ${pending.length} tareas no completadas de ${prevName}, con las horas que les faltan como nuevo estimado. Quedarán marcadas como “Viene de ${prevName}”.`
                : prev
                  ? `${prevName} no dejó tareas pendientes.`
                  : 'Este será el primer tablero del equipo.'}
              {drafts.length > 0 && ` También se incluirán las ${drafts.length} tareas del borrador.`}
            </p>
            {pending.length > 0 && (
              <ul aria-label="Tareas pendientes" style={{ border: '1px solid #EFEDF2', borderRadius: 12, marginBottom: 20, padding: 0, listStyle: 'none' }}>
                {pending.map((t, i) => {
                  const st = statusMeta(t.status);
                  return (
                    <li key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderTop: i ? '1px solid #F3F1F6' : undefined }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: st.c, flex: 'none' }} />
                      <span style={{ flex: 1, fontWeight: 600, minWidth: 0 }}>{t.name}</span>
                      <span style={{ fontSize: 12, color: C.muted }}>{st.l}</span>
                      <span style={{ fontSize: 12, color: C.muted, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>Faltan {formatMinutes(t.leftMinutes)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button className="hv-primary" disabled={p.busy} onClick={() => void p.createWeek(true)} style={{ ...primaryBtn, padding: '12px 18px' }}>
                {pending.length ? `Crear tablero y traer ${pending.length} pendientes` : 'Crear tablero'}
              </button>
              {pending.length > 0 && (
                <button disabled={p.busy} onClick={() => void p.createWeek(false)} style={{ ...secondaryBtn, padding: '12px 18px' }}>
                  {drafts.length ? 'Crear tablero sin pendientes' : 'Crear tablero vacío'}
                </button>
              )}
            </div>
          </>
        ) : (
          <div role="note" style={{ background: C.soft, borderRadius: 10, padding: '12px 14px', color: C.ink2, fontSize: 13, marginTop: 12, lineHeight: 1.5 }}>
            {planning
              ? p.isAdmin
                ? `Puedes ir dejando tareas en el borrador. Este sprint se podrá crear cuando exista el anterior; al crearlo, el borrador pasa al tablero.`
                : 'Puedes ir dejando tareas en el borrador. Coordinación crea el sprint; al crearlo, el borrador pasa al tablero.'
              : p.isAdmin
                ? `Solo se puede crear el tablero de la semana siguiente a la última registrada o el de la semana actual. Para planear con anticipación hay borradores en los próximos ${PLAN_AHEAD_WEEKS} sprints.`
                : 'Coordinación crea el tablero de cada semana. Cuando esté listo, aparecerá aquí.'}
          </div>
        )}
      </div>
    </div>
  );
}

/** Tareas planeadas con anticipación para un sprint que aún no existe. */
function DraftBoard({ p, name, drafts, canAdd }: { p: Planner; name: string; drafts: TaskDTO[]; canAdd: boolean }) {
  const [quick, setQuick] = useState('');
  const [adding, setAdding] = useState(false);
  const est = drafts.reduce((x, t) => x + estimateMinutes(t), 0);
  const onKey = async (e: KeyboardEvent<HTMLInputElement>): Promise<void> => {
    if (e.key !== 'Enter' || !quick.trim() || adding) return;
    setAdding(true);
    const ok = await p.quickAdd('plan', quick);
    setAdding(false);
    if (ok) setQuick('');
  };
  return (
    <section aria-label={`Borrador de ${name}`} data-testid="draft-board" style={{ flex: '2 1 480px', background: '#fff', border: `1px dashed #C9C3D2`, borderRadius: 16, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', flexWrap: 'wrap', borderBottom: `3px dashed ${C.purple}` }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h3 style={{ fontFamily: LEXEND, fontWeight: 600, fontSize: 17, margin: 0 }}>Borrador de {name}</h3>
            <span data-testid="count-draft" style={{ background: '#F1E9F7', color: C.purple, fontWeight: 800, fontSize: 12, borderRadius: 999, padding: '2px 8px' }}>
              {drafts.length}
            </span>
          </div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>Lo que ya sabes que vas a planear. Se convierte en tareas del sprint cuando se crea.</div>
        </div>
        {drafts.length > 0 && (
          <div style={{ fontSize: 13, color: C.ink2, fontVariantNumeric: 'tabular-nums' }}>
            Est. <b>{formatMinutes(est)}</b>
          </div>
        )}
        {canAdd && (
          <button onClick={() => p.newTask('plan')} style={{ border: `1px solid ${C.purple}`, color: C.purple, background: '#fff', borderRadius: 9, padding: '6px 12px', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            + Agregar
          </button>
        )}
      </div>
      {drafts.map((t) => {
        const pr = priorityMeta(t.priority);
        const client = p.clientName(t);
        return (
          <button
            key={t.id}
            data-testid="draft-row"
            className="hv-row"
            onClick={() => p.openTask(t.id)}
            style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '10px 16px', border: 0, borderTop: `1px solid ${C.line2}`, background: '#fff', textAlign: 'left', font: 'inherit', color: C.ink, cursor: 'pointer' }}
          >
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: pr.c, flex: 'none' }} title={`Prioridad ${pr.l.toLowerCase()}`} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name || 'Sin título'}</span>
              {client && <span style={{ fontSize: 11, fontWeight: 700, color: C.ink2, background: C.soft, borderRadius: 6, padding: '1px 7px' }}>{client}</span>}
            </span>
            <span style={{ display: 'flex' }}>
              {t.assignees.map((a) => (
                <Avatar key={a.userId} user={personFor(a.userId, p.team)} size={24} overlap={6} />
              ))}
            </span>
            <span style={{ fontSize: 12, color: C.muted, fontVariantNumeric: 'tabular-nums', width: 56, textAlign: 'right' }}>{formatMinutes(estimateMinutes(t))}</span>
          </button>
        );
      })}
      {!drafts.length && <div style={{ padding: '18px 16px', color: C.muted, fontSize: 13 }}>Aún no hay tareas en este borrador.</div>}
      {canAdd && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 16px', borderTop: `1px solid ${C.line2}`, background: '#FBFAFC' }}>
          <span aria-hidden="true" style={{ color: C.purple, fontWeight: 800, fontSize: 16, width: 30, textAlign: 'center' }}>
            +
          </span>
          <input
            value={quick}
            onChange={(e) => setQuick(e.target.value)}
            onKeyDown={(e) => void onKey(e)}
            placeholder="Agregar tarea al borrador y presionar Enter"
            aria-label="Agregar tarea al borrador y presionar Enter"
            maxLength={200}
            disabled={adding}
            style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', outline: 'none', padding: '8px 0', fontSize: 14 }}
          />
        </div>
      )}
    </section>
  );
}
