import { formatMinutes, formatSeconds, type WeekStats } from '../../shared/rules.ts';
import { C, LEXEND } from './ui.tsx';

interface Card {
  label: string;
  value: string;
  sub: string;
  /** Detalle en filas etiquetadas (p. ej. horas estimadas vs completadas). */
  rows?: Array<[string, string]>;
  hint?: string;
  color: string;
  valueColor: string;
  bar?: number;
}

export function StatsCards({ s, capacityHours }: { s: WeekStats; capacityHours: number }) {
  const cards: Card[] = [
    {
      label: 'Cumplimiento del sprint',
      value: `${s.sprintProgress}%`,
      sub: `${s.finishedPlan} de ${s.totalPlan} tareas planeadas finalizadas`,
      rows: [
        ['Horas estimadas', formatMinutes(s.planEstimateMinutes)],
        ['Horas completadas', formatMinutes(s.completedEstimateMinutes)],
        ['Horas registradas', formatSeconds(s.planRealSeconds)],
      ],
      hint: 'El % es el promedio del avance de cada tarea planeada; las completadas y las cerradas cuentan 100 %. No depende de las horas registradas. Horas completadas = estimado de las tareas ya completadas.',
      color: C.purple,
      valueColor: C.ink,
      bar: s.sprintProgress,
    },
    {
      label: 'Tareas adicionales',
      value: `${s.extraCount} ${s.extraCount === 1 ? 'tarea' : 'tareas'} · ${formatSeconds(s.extraRealSeconds)}`,
      sub: `${s.extraSharePct}% de las horas reales de la semana`,
      color: C.pink,
      valueColor: C.ink,
    },
    {
      label: 'Vencidas sin completar',
      value: String(s.overdue),
      sub: s.overdue ? 'revisa la justificación de cada una' : 'todo al día',
      color: C.yellow,
      valueColor: s.overdue ? C.overRed : C.ink,
    },
    {
      label: 'Personas excedidas',
      value: `${s.exceeded} de ${s.teamSize}`,
      sub: `superan ${formatMinutes(capacityHours * 60)} esta semana`,
      color: C.blue,
      valueColor: s.exceeded ? C.overRed : C.ink,
    },
  ];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12, marginTop: 20 }}>
      {cards.map((c) => (
        <div key={c.label} data-testid="stat-card" style={{ background: '#fff', border: `1px solid ${C.line}`, borderRadius: 14, padding: '14px 16px', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: C.muted, fontWeight: 700 }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: c.color }} />
            {c.label}
            {c.hint && (
              <span title={c.hint} aria-label={c.hint} role="img" style={{ marginLeft: 'auto', width: 16, height: 16, borderRadius: '50%', border: `1px solid ${C.line}`, display: 'grid', placeItems: 'center', fontSize: 10, color: C.muted, cursor: 'help' }}>
                i
              </span>
            )}
          </div>
          <div style={{ fontFamily: LEXEND, fontSize: 24, fontWeight: 600, marginTop: 6, fontVariantNumeric: 'tabular-nums', color: c.valueColor, overflowWrap: 'anywhere' }}>{c.value}</div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{c.sub}</div>
          {c.rows && (
            <dl style={{ display: 'grid', gridTemplateColumns: 'auto auto', justifyContent: 'space-between', gap: '2px 12px', margin: '8px 0 0', fontSize: 12 }}>
              {c.rows.map(([k, v]) => (
                <div key={k} style={{ display: 'contents' }}>
                  <dt style={{ color: C.muted }}>{k}</dt>
                  <dd data-testid={`stat-${k}`} style={{ margin: 0, fontWeight: 800, color: C.ink, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {c.bar !== undefined && (
            <div role="progressbar" aria-valuenow={c.bar} aria-valuemin={0} aria-valuemax={100} aria-label={c.label} style={{ height: 6, background: '#EFEDF2', borderRadius: 999, overflow: 'hidden', marginTop: 10 }}>
              <div style={{ height: '100%', borderRadius: 999, width: `${c.bar}%`, background: c.color }} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
