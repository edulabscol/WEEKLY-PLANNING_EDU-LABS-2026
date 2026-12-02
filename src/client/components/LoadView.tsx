import { useState } from 'react';
import { computeTeamLoad, formatMinutes, formatSeconds, sortForList } from '../../shared/rules.ts';
import type { TaskDTO } from '../../shared/types.ts';
import type { Planner } from '../hooks/usePlanner.ts';
import { EffortPie } from './EffortPie.tsx';
import { TaskTable } from './ListView.tsx';
import { Avatar, C, LEXEND } from './ui.tsx';

export function LoadView({ p, tasks, mobile, table }: { p: Planner; tasks: TaskDTO[]; mobile: boolean; table: boolean }) {
  const [openUser, setOpenUser] = useState<string | null>(null);
  const [tip, setTip] = useState<{ userId: string; kind: 'plan' | 'extra' } | null>(null);
  const cap = p.settings.capacityHours;
  const load = computeTeamLoad(tasks, p.team, cap);
  const scale = Math.max(cap * 1.25 * 3600, ...load.map((l) => l.realSeconds));
  // La 3.ª columna tiene ancho fijo suficiente para "100h 45m" + "Disponible 39h 45m": así las horas
  // nunca se montan sobre la barra y todas las barras conservan la misma escala.
  const cols = mobile ? '1fr' : 'minmax(200px,260px) minmax(0,1fr) 320px';
  return (
    <section aria-label="Carga del equipo" data-testid="load-view" style={{ marginTop: 24, background: '#fff', border: `1px solid ${C.line}`, borderRadius: 16, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 16, flexWrap: 'wrap', borderBottom: `1px solid ${C.line2}` }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <h3 style={{ fontFamily: LEXEND, fontWeight: 600, fontSize: 17, margin: 0 }}>Carga del equipo · {p.sprintName(p.weekId)}</h3>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
            Horas ejecutadas por persona frente a las estimadas y a la capacidad semanal de {formatMinutes(cap * 60)}. En tareas completadas cuenta el mayor entre lo estimado y lo registrado. Toca una persona para ver en qué tareas estuvo.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 14, fontSize: 12, color: C.ink2, flexWrap: 'wrap' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 12, height: 12, borderRadius: 3, background: C.purple }} />
            Ejecutadas planeadas
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 12, height: 12, borderRadius: 3, background: C.pink }} />
            Ejecutadas no planeadas
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 2, height: 14, background: C.ink }} />
            Capacidad
          </span>
        </div>
      </div>
      {!load.length && <div style={{ padding: 16, color: C.muted }}>No hay personas en el equipo. Coordinación puede agregarlas en “Equipo y ajustes”.</div>}
      {load.map((l) => {
        const open = openUser === l.user.id;
        const state = l.state === 'exceeded' ? [`Excedido +${formatMinutes(l.deltaMinutes)}`, '#FDE4ED', '#A10F43'] : l.state === 'limit' ? ['Al límite', '#FFF3CF', '#7A5A00'] : [`Disponible ${formatMinutes(l.deltaMinutes)}`, '#ECF6DE', '#47740A'];
        const items = open ? tasks.filter((t) => t.assignees.some((a) => a.userId === l.user.id)) : [];
        return (
          <div key={l.user.id} data-testid="load-row">
            <button
              onClick={() => setOpenUser(open ? null : l.user.id)}
              aria-expanded={open}
              aria-label={`${l.user.name}: ${formatMinutes(l.estimateMinutes)} estimadas, ${formatSeconds(l.realSeconds)} ejecutadas (${formatSeconds(l.planSeconds)} planeadas, ${formatSeconds(l.extraSeconds)} no planeadas)${l.assumedSeconds > 0 ? `, de las cuales ${formatSeconds(l.assumedSeconds)} se asumen de tareas completadas` : ''}. ${state[0]}`}
              className="hv-row"
              style={{ display: 'grid', gridTemplateColumns: cols, gap: 16, alignItems: 'center', padding: '14px 16px', border: 0, borderTop: `1px solid ${C.line2}`, cursor: 'pointer', width: '100%', background: '#fff', textAlign: 'left', font: 'inherit', color: C.ink }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <Avatar user={l.user} size={36} ring={false} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700 }}>{l.user.name}</div>
                  <div style={{ fontSize: 12, color: C.muted }}>
                    {l.user.jobTitle} · {l.taskCount} {l.taskCount === 1 ? 'tarea' : 'tareas'}
                  </div>
                </div>
              </div>
              <div>
                <div style={{ position: 'relative', height: 18, background: C.line2, borderRadius: 6, overflow: 'visible' }}>
                  <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, display: 'flex', borderRadius: 6, overflow: 'hidden', width: `${(l.realSeconds / scale) * 100}%` }}>
                    <div
                      data-testid="bar-plan"
                      title={`Ejecutadas planeadas: ${formatSeconds(l.planSeconds)}`}
                      onMouseEnter={() => setTip({ userId: l.user.id, kind: 'plan' })}
                      onMouseLeave={() => setTip(null)}
                      style={{ background: C.purple, width: `${l.realSeconds ? (l.planSeconds / l.realSeconds) * 100 : 0}%`, filter: tip?.userId === l.user.id && tip.kind === 'plan' ? 'brightness(1.2)' : undefined }}
                    />
                    <div
                      data-testid="bar-extra"
                      title={`Ejecutadas no planeadas: ${formatSeconds(l.extraSeconds)}`}
                      onMouseEnter={() => setTip({ userId: l.user.id, kind: 'extra' })}
                      onMouseLeave={() => setTip(null)}
                      style={{ background: C.pink, flex: 1, filter: tip?.userId === l.user.id && tip.kind === 'extra' ? 'brightness(1.1)' : undefined }}
                    />
                  </div>
                  <div style={{ position: 'absolute', top: -4, bottom: -4, width: 2, background: C.ink, left: `${((cap * 3600) / scale) * 100}%` }} />
                  {tip?.userId === l.user.id && (
                    <div
                      role="tooltip"
                      data-testid="bar-tooltip"
                      style={{
                        position: 'absolute',
                        bottom: 26,
                        left: `${Math.min(Math.max(((tip.kind === 'plan' ? l.planSeconds / 2 : l.planSeconds + l.extraSeconds / 2) / scale) * 100, 6), 94)}%`,
                        transform: 'translateX(-50%)',
                        background: C.ink,
                        color: '#fff',
                        borderRadius: 8,
                        padding: '6px 10px',
                        fontSize: 12,
                        whiteSpace: 'nowrap',
                        pointerEvents: 'none',
                        zIndex: 5,
                        boxShadow: '0 6px 16px rgba(30,26,36,.2)',
                      }}
                    >
                      <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: tip.kind === 'plan' ? '#B98BDB' : '#FF7AA6', marginRight: 6 }} />
                      {tip.kind === 'plan' ? 'Ejecutadas planeadas' : 'Ejecutadas no planeadas'}: <b>{formatSeconds(tip.kind === 'plan' ? l.planSeconds : l.extraSeconds)}</b>
                      {l.realSeconds > 0 && <span style={{ opacity: 0.75 }}> · {Math.round(((tip.kind === 'plan' ? l.planSeconds : l.extraSeconds) / l.realSeconds) * 100)}%</span>}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 12, fontSize: 12, color: C.muted, marginTop: 6, fontVariantNumeric: 'tabular-nums', flexWrap: 'wrap' }}>
                  <span data-testid="load-summary">
                    <b style={{ color: C.ink2 }}>{formatMinutes(l.estimateMinutes)}</b> estimadas · ejecutadas <b style={{ color: C.ink }}>{formatSeconds(l.realSeconds)}</b>
                  </span>
                  {l.assumedSeconds > 0 && (
                    <span data-testid="load-assumed" title="Tareas completadas con menos tiempo registrado que el estimado: se cuenta el estimado." style={{ color: C.ink2 }}>
                      Incluye {formatSeconds(l.assumedSeconds)} asumidas de tareas completadas
                    </span>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: mobile ? 'flex-start' : 'flex-end' }}>
                <span style={{ fontFamily: LEXEND, fontWeight: 600, fontSize: 20, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{formatSeconds(l.realSeconds)}</span>
                <span data-testid="load-state" style={{ fontSize: 12, fontWeight: 800, borderRadius: 999, padding: '4px 10px', whiteSpace: 'nowrap', background: state[1], color: state[2] }}>
                  {state[0]}
                </span>
                <span aria-hidden="true" style={{ fontSize: 11, color: C.muted, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}>
                  ▼
                </span>
              </div>
            </button>
            {open && (
              <div style={{ background: '#FBFAFC', borderTop: `1px solid ${C.line2}`, padding: '8px 16px 14px', animation: 'elin .2s ease' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0 8px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: C.muted, textTransform: 'uppercase', letterSpacing: '.06em', flex: 1 }}>Tareas de {l.user.firstName} esta semana</span>
                  <button
                    onClick={() => {
                      p.setFilter(l.user.id);
                      p.setView('lista');
                    }}
                    style={{ border: 0, background: 'transparent', color: C.purple, fontWeight: 700, fontSize: 13, cursor: 'pointer', textDecoration: 'underline' }}
                  >
                    Ver en la lista
                  </button>
                </div>
                {(['plan', 'extra'] as const).map((type) => {
                  const group = sortForList(items.filter((t) => t.type === type));
                  if (!group.length) return null;
                  const plan = type === 'plan';
                  return (
                    <section
                      key={type}
                      aria-label={`${plan ? 'Planeación' : 'Tareas adicionales'} de ${l.user.firstName}`}
                      data-testid={`load-tasks-${type}`}
                      style={{ background: '#fff', border: `1px solid ${C.line}`, borderRadius: 12, overflow: 'hidden', marginTop: 8 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 16px', borderBottom: `3px solid ${plan ? C.purple : C.pink}` }}>
                        <span style={{ fontFamily: LEXEND, fontWeight: 600, fontSize: 14 }}>{plan ? 'Planeación' : 'Tareas adicionales'}</span>
                        <span style={{ background: plan ? '#F1E9F7' : '#FDE4ED', color: plan ? C.purple : '#C2134F', fontWeight: 800, fontSize: 12, borderRadius: 999, padding: '1px 8px' }}>{group.length}</span>
                      </div>
                      <TaskTable p={p} tasks={group} desktop={table} userId={l.user.id} showCounted />
                    </section>
                  );
                })}
                {!items.length && <div style={{ fontSize: 13, color: C.muted, padding: '6px 0' }}>Sin tareas asignadas esta semana.</div>}
              </div>
            )}
          </div>
        );
      })}
      <div style={{ borderTop: `1px solid ${C.line}` }}>
        <EffortPie p={p} tasks={tasks} />
      </div>
    </section>
  );
}
