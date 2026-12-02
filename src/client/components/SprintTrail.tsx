import type { Planner } from '../hooks/usePlanner.ts';
import { C } from './ui.tsx';

/**
 * Sprints por los que ha pasado una tarea ("SP0 › SP1 › SP2"), discreto.
 * En listas solo aparece si la tarea pasó por más de un sprint.
 */
export function SprintTrail({ p, trail, always = false }: { p: Pick<Planner, 'sprintTag' | 'sprintName'>; trail: readonly string[]; always?: boolean }) {
  if (!trail.length || (!always && trail.length < 2)) return null;
  const full = trail.map((w) => p.sprintName(w)).join(', ');
  return (
    <span
      data-testid="sprint-trail"
      title={trail.length > 1 ? `Ha estado en: ${full}` : `En ${full}`}
      aria-label={trail.length > 1 ? `Ha estado en ${trail.length} sprints: ${full}` : `Sprint: ${full}`}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5, fontWeight: 700, color: C.muted, border: `1px solid ${C.line}`, borderRadius: 6, padding: '0 6px', lineHeight: '17px', whiteSpace: 'nowrap', background: '#fff' }}
    >
      {trail.length > 1 && <span aria-hidden="true">↻</span>}
      {trail.map((w, i) => (
        <span key={w} aria-hidden="true" style={{ color: i === trail.length - 1 ? C.ink2 : C.muted2, fontWeight: i === trail.length - 1 ? 800 : 700 }}>
          {i > 0 && <span style={{ color: C.muted2, margin: '0 2px 0 0' }}>›</span>}
          {p.sprintTag(w)}
        </span>
      ))}
    </span>
  );
}
