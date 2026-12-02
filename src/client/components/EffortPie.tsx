import { useState } from 'react';
import { effortByClient, formatSeconds } from '../../shared/rules.ts';
import type { TaskDTO } from '../../shared/types.ts';
import type { Planner } from '../hooks/usePlanner.ts';
import { Avatar, C, LEXEND } from './ui.tsx';

/** Paleta de la marca + colores distinguibles. "Sin cliente" va siempre en gris. */
const PALETTE = ['#5E1A8C', '#22A7E8', '#E6195F', '#7DBA1F', '#FFC20E', '#0B6A99', '#B88300', '#A10F43'];
const NONE = '#C9C3D2';

const R = 64;
const STROKE = 26;
const CIRC = 2 * Math.PI * R;

/** ¿Dónde estuvo el esfuerzo? Tiempo registrado del sprint por cliente, del equipo o de una persona. */
export function EffortPie({ p, tasks }: { p: Planner; tasks: TaskDTO[] }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const clientNames: Record<string, string> = {};
  for (const c of p.clients) clientNames[c.id] = c.name;
  const data = effortByClient(tasks, { userId, clientNames, max: 8 });
  const total = data.reduce((x, d) => x + d.seconds, 0);
  let palette = 0;
  const colored = data.map((d) => ({ ...d, color: d.key === 'none' ? NONE : (PALETTE[palette++ % PALETTE.length] ?? C.purple) }));
  const focus = colored.find((d) => d.key === hover) ?? null;
  const who = userId ? p.team.find((u) => u.id === userId) : null;
  const summary = colored.map((d) => `${d.label}: ${formatSeconds(d.seconds)} (${d.pct}%)`).join('; ');

  let offset = 0;
  return (
    <section aria-label="Tiempo por cliente" data-testid="effort-pie" style={{ padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <h4 style={{ fontFamily: LEXEND, fontWeight: 600, fontSize: 15, margin: 0 }}>¿Dónde estuvo el esfuerzo?</h4>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>Horas registradas en este sprint por cliente{who ? ` · ${who.name}` : ' · todo el equipo'}.</div>
        </div>
        <div role="group" aria-label="Ver gráfica de" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[null, ...p.team.map((u) => u.id)].map((id) => {
            const u = id ? p.team.find((x) => x.id === id) : null;
            const on = userId === id;
            return (
              <button
                key={id ?? 'team'}
                aria-pressed={on}
                onClick={() => setUserId(id)}
                style={{ display: 'flex', alignItems: 'center', gap: 6, border: `1px solid ${on ? C.purple : C.line}`, background: on ? C.purple : '#fff', color: on ? '#fff' : C.ink2, borderRadius: 999, padding: u ? '3px 10px 3px 3px' : '5px 12px', fontSize: 12, fontWeight: 800, cursor: 'pointer' }}
              >
                {u && <Avatar user={u} size={22} ring={false} decorative />}
                {u ? u.firstName : 'Equipo'}
              </button>
            );
          })}
        </div>
      </div>

      {!total ? (
        <div style={{ color: C.muted, fontSize: 13, padding: '18px 0 4px' }}>{who ? `${who.firstName} aún no registra tiempo en este sprint.` : 'Aún no hay tiempo registrado en este sprint.'}</div>
      ) : (
        <div style={{ display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap', marginTop: 12 }}>
          <svg viewBox="0 0 180 180" width={180} height={180} role="img" aria-label={`Distribución del tiempo por cliente. ${summary}`} style={{ flex: 'none' }}>
            <g transform="rotate(-90 90 90)">
              {colored.map((d) => {
                const len = (d.seconds / total) * CIRC;
                const seg = (
                  <circle
                    key={d.key}
                    cx={90}
                    cy={90}
                    r={R}
                    fill="none"
                    stroke={d.color}
                    strokeWidth={hover === d.key ? STROKE + 6 : STROKE}
                    strokeDasharray={`${Math.max(len - (colored.length > 1 ? 1.5 : 0), 0.5)} ${CIRC}`}
                    strokeDashoffset={-offset}
                    opacity={hover && hover !== d.key ? 0.35 : 1}
                    onMouseEnter={() => setHover(d.key)}
                    onMouseLeave={() => setHover(null)}
                    style={{ transition: 'stroke-width .12s, opacity .12s', cursor: 'default' }}
                  />
                );
                offset += len;
                return seg;
              })}
            </g>
            <text x={90} y={focus ? 82 : 86} textAnchor="middle" fontSize={focus ? 11 : 12} fill={C.muted} style={{ fontWeight: 700 }}>
              {focus ? (focus.label.length > 18 ? `${focus.label.slice(0, 17)}…` : focus.label) : 'Total'}
            </text>
            <text x={90} y={focus ? 102 : 106} textAnchor="middle" fontSize={18} fill={C.ink} style={{ fontFamily: LEXEND, fontWeight: 600 }}>
              {focus ? `${focus.pct}%` : formatSeconds(total)}
            </text>
            {focus && (
              <text x={90} y={118} textAnchor="middle" fontSize={11} fill={C.muted}>
                {formatSeconds(focus.seconds)}
              </text>
            )}
          </svg>
          <ul aria-label="Horas por cliente" style={{ listStyle: 'none', margin: 0, padding: 0, flex: 1, minWidth: 220, maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {colored.map((d, i) => (
              <li
                key={d.key}
                data-testid="pie-legend"
                onMouseEnter={() => setHover(d.key)}
                onMouseLeave={() => setHover(null)}
                style={{ display: 'grid', gridTemplateColumns: '12px minmax(0,1fr) auto 44px', gap: 10, alignItems: 'center', padding: '5px 8px', borderRadius: 8, background: hover === d.key ? C.soft : 'transparent', fontSize: 13 }}
              >
                <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 3, background: d.color }} />
                <span style={{ fontWeight: i === 0 ? 800 : 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.label}>
                  {d.label}
                  {i === 0 && colored.length > 1 && <span style={{ fontSize: 11, fontWeight: 700, color: C.purple, marginLeft: 6 }}>Mayor esfuerzo</span>}
                </span>
                <span style={{ fontVariantNumeric: 'tabular-nums', color: C.ink2 }}>{formatSeconds(d.seconds)}</span>
                <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800, textAlign: 'right' }}>{d.pct}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
