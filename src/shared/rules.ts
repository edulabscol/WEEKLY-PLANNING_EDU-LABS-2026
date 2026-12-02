// Reglas de negocio y cálculos puros (sin E/S). Usados por el servidor y por la interfaz.
import { DEFAULT_PROGRESS, isFinished, STATUS_ORDER } from './constants.ts';
import type { AssigneeDTO, TaskDTO, TaskStatus, UserDTO } from './types.ts';

// ---------------------------------------------------------------- formato de tiempo

/** Formatea minutos como en el prototipo: "3h", "45m", "2h 15m", "0h". */
export function formatMinutes(totalMinutes: number): string {
  const m = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (r === 0) return `${h}h`;
  return h ? `${h}h ${r}m` : `${r}m`;
}

export function formatSeconds(seconds: number): string {
  return formatMinutes(seconds / 60);
}

/** Divide minutos en [horas, minutos]. */
export function splitHM(totalMinutes: number): [number, number] {
  const m = Math.max(0, Math.round(totalMinutes));
  return [Math.floor(m / 60), m % 60];
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatQuickAdd(minutes: number): string {
  return minutes < 60 ? `${minutes} min` : `${minutes / 60} h`;
}

// ---------------------------------------------------------------- estado y avance

export interface StatusProgress {
  status: TaskStatus;
  progress: number;
}

/**
 * Aplica las reglas de consistencia entre estado y avance:
 * - Completar ⇒ avance 100 %.
 * - Cerrar (no se hará) ⇒ conserva el avance que tenía.
 * - Salir de "Completada" (o de un 100 %) ⇒ avance por defecto del nuevo estado.
 * - Avance 100 % ⇒ Completada; bajar de 100 % una completada ⇒ En curso.
 * - Avance > 0 sobre "Por hacer" ⇒ En curso. Una cerrada sigue cerrada si su avance cambia (salvo 100 %).
 */
export function applyStatusProgressRules(current: StatusProgress, patch: Partial<StatusProgress>): StatusProgress {
  const { status, progress } = patch;
  if (status !== undefined && progress !== undefined) {
    if (status === 'done') return { status, progress: 100 };
    if (status === 'closed') return { status, progress };
    if (progress === 100) return { status: 'done', progress };
    return { status, progress };
  }
  if (status !== undefined) {
    if (status === 'done') return { status, progress: 100 };
    if (status === 'closed') return { status, progress: current.progress };
    if (current.status === 'done' || current.progress === 100) return { status, progress: DEFAULT_PROGRESS[status] };
    return { status, progress: current.progress };
  }
  if (progress !== undefined) {
    if (progress === 100) return { status: 'done', progress };
    if (current.status === 'done') return { status: 'doing', progress };
    if (progress > 0 && current.status === 'todo') return { status: 'doing', progress };
    return { status: current.status, progress };
  }
  return { ...current };
}

// ---------------------------------------------------------------- horas

export function estimateMinutes(task: Pick<TaskDTO, 'assignees'>, userId: string | null = null): number {
  return task.assignees.filter((a) => !userId || a.userId === userId).reduce((x, a) => x + a.estimateMinutes, 0);
}

export function realSeconds(task: Pick<TaskDTO, 'assignees'>, userId: string | null = null): number {
  return task.assignees.filter((a) => !userId || a.userId === userId).reduce((x, a) => x + a.realSeconds, 0);
}

/** Estimado de arrastre: lo que falta, con mínimo de 1 hora (regla del prototipo). */
export function carryEstimateMinutes(a: Pick<AssigneeDTO, 'estimateMinutes' | 'realSeconds'>): number {
  return Math.max(Math.round(a.estimateMinutes - a.realSeconds / 60), 60);
}

/** Horas que faltan para una tarea pendiente (mínimo 1 h). */
export function pendingLeftMinutes(task: Pick<TaskDTO, 'assignees'>): number {
  const left = task.assignees.reduce((x, a) => x + a.estimateMinutes - a.realSeconds / 60, 0);
  return Math.max(Math.round(left), 60);
}

/** Tiempo total de la persona (o de todas) en la tarea, sumando los sprints anteriores. */
export function totalSeconds(task: Pick<TaskDTO, 'assignees' | 'priorSeconds'>, userId: string | null = null): number {
  if (!userId) return task.priorSeconds + realSeconds(task);
  const a = task.assignees.find((x) => x.userId === userId);
  return a ? a.priorSeconds + a.realSeconds : 0;
}

/**
 * Avance del sprint: promedio del avance de cada tarea. Las tareas finalizadas (Completada o Cerrada)
 * cuentan como 100 %. No depende de las horas registradas.
 */
export function sprintProgress(tasks: ReadonlyArray<Pick<TaskDTO, 'status' | 'progress'>>): number {
  if (!tasks.length) return 0;
  const sum = tasks.reduce((acc, t) => acc + (isFinished(t.status) ? 100 : t.progress), 0);
  return Math.round(sum / tasks.length);
}

export function isOverdue(task: Pick<TaskDTO, 'status' | 'dueDate'>, today: string): boolean {
  return !isFinished(task.status) && !!task.dueDate && task.dueDate < today;
}

/** Suma segundos del cronómetro en curso a la persona correspondiente. */
export function withLiveTimer(tasks: readonly TaskDTO[], timer: { taskId: string; userId: string } | null, elapsedSeconds: number): TaskDTO[] {
  if (!timer || elapsedSeconds <= 0) return tasks.slice();
  return tasks.map((t) =>
    t.id !== timer.taskId
      ? t
      : { ...t, assignees: t.assignees.map((a) => (a.userId === timer.userId ? { ...a, realSeconds: a.realSeconds + elapsedSeconds } : a)) },
  );
}

// ---------------------------------------------------------------- filtros y orden

export function filterTasks(tasks: readonly TaskDTO[], opts: { userId: string | null; query: string; clientName?: (t: TaskDTO) => string }): TaskDTO[] {
  const q = opts.query.trim().toLowerCase();
  return tasks.filter(
    (t) =>
      (!opts.userId || t.assignees.some((a) => a.userId === opts.userId)) &&
      (!q || `${t.name} ${opts.clientName ? opts.clientName(t) : t.project} ${t.requestedBy}`.toLowerCase().includes(q)),
  );
}

export function sortForList(tasks: readonly TaskDTO[]): TaskDTO[] {
  return tasks.slice().sort((x, y) => STATUS_ORDER[x.status] - STATUS_ORDER[y.status] || (x.dueDate ?? '').localeCompare(y.dueDate ?? ''));
}

export function sortByDue(tasks: readonly TaskDTO[]): TaskDTO[] {
  return tasks.slice().sort((x, y) => (x.dueDate ?? '').localeCompare(y.dueDate ?? ''));
}

// ---------------------------------------------------------------- indicadores

export interface WeekStats {
  sprintProgress: number;
  /** Tareas planeadas finalizadas (Completada o Cerrada). */
  finishedPlan: number;
  totalPlan: number;
  planRealSeconds: number;
  /** Horas estimadas de todas las tareas planeadas. */
  planEstimateMinutes: number;
  /** Horas estimadas de las tareas planeadas ya completadas. */
  completedEstimateMinutes: number;
  extraCount: number;
  extraRealSeconds: number;
  extraSharePct: number;
  overdue: number;
  exceeded: number;
  teamSize: number;
}

export function computeWeekStats(visible: readonly TaskDTO[], all: readonly TaskDTO[], opts: { userId: string | null; today: string; team: readonly UserDTO[]; capacityHours: number }): WeekStats {
  let planReal = 0;
  let extraReal = 0;
  let planEst = 0;
  let completedEst = 0;
  let overdue = 0;
  for (const t of visible) {
    const r = realSeconds(t, opts.userId);
    if (t.type === 'plan') {
      planReal += r;
      const e = estimateMinutes(t, opts.userId);
      planEst += e;
      if (t.status === 'done') completedEst += e;
    } else {
      extraReal += r;
    }
    if (isOverdue(t, opts.today)) overdue++;
  }
  const plan = visible.filter((t) => t.type === 'plan');
  const load = computeTeamLoad(all, opts.team, opts.capacityHours);
  return {
    sprintProgress: sprintProgress(plan),
    finishedPlan: plan.filter((t) => isFinished(t.status)).length,
    totalPlan: plan.length,
    planRealSeconds: planReal,
    planEstimateMinutes: planEst,
    completedEstimateMinutes: completedEst,
    extraCount: visible.filter((t) => t.type === 'extra').length,
    extraRealSeconds: extraReal,
    extraSharePct: Math.round((extraReal / (planReal + extraReal || 1)) * 100),
    overdue,
    exceeded: load.filter((l) => l.state === 'exceeded').length,
    teamSize: opts.team.length,
  };
}

export type LoadState = 'exceeded' | 'limit' | 'available';

export interface PersonLoad {
  user: UserDTO;
  taskCount: number;
  /** Carga en tareas planeadas (ver loadSecondsFor). */
  planSeconds: number;
  /** Carga en tareas adicionales (ver loadSecondsFor). */
  extraSeconds: number;
  estimateMinutes: number;
  /** Carga total: planeadas + adicionales. */
  realSeconds: number;
  /** Tiempo registrado de verdad (sin lo asumido). */
  registeredSeconds: number;
  /** Tiempo asumido: estimado no registrado de tareas completadas. */
  assumedSeconds: number;
  state: LoadState;
  /** Exceso (si "exceeded") o disponibilidad (si "available"), en minutos. */
  deltaMinutes: number;
}

export function loadState(realSecs: number, capacityHours: number): { state: LoadState; deltaMinutes: number } {
  const capSecs = capacityHours * 3600;
  if (realSecs > capSecs) return { state: 'exceeded', deltaMinutes: (realSecs - capSecs) / 60 };
  if (realSecs >= capSecs * 0.9) return { state: 'limit', deltaMinutes: 0 };
  return { state: 'available', deltaMinutes: (capSecs - realSecs) / 60 };
}

/**
 * Carga de una persona en una tarea: lo registrado; pero si la tarea está Completada cuenta el
 * mayor entre su estimado y lo registrado (se asume que tomó al menos el tiempo estimado aunque
 * no lo haya registrado). Una tarea Cerrada (no se ejecutó) solo cuenta lo registrado.
 */
export function loadSecondsFor(task: Pick<TaskDTO, 'status'>, a: Pick<AssigneeDTO, 'realSeconds' | 'estimateMinutes'>): number {
  return task.status === 'done' ? Math.max(a.realSeconds, a.estimateMinutes * 60) : a.realSeconds;
}

export function computeTeamLoad(tasks: readonly TaskDTO[], team: readonly UserDTO[], capacityHours: number): PersonLoad[] {
  return team.map((user) => {
    let plan = 0;
    let extra = 0;
    let est = 0;
    let registered = 0;
    let n = 0;
    for (const t of tasks) {
      for (const a of t.assignees) {
        if (a.userId !== user.id) continue;
        n++;
        est += a.estimateMinutes;
        registered += a.realSeconds;
        const secs = loadSecondsFor(t, a);
        if (t.type === 'plan') plan += secs;
        else extra += secs;
      }
    }
    const total = plan + extra;
    return {
      user,
      taskCount: n,
      planSeconds: plan,
      extraSeconds: extra,
      estimateMinutes: est,
      realSeconds: total,
      registeredSeconds: registered,
      assumedSeconds: total - registered,
      ...loadState(total, capacityHours),
    };
  });
}

// ---------------------------------------------------------------- usuarios

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? '';
  const second = parts[1];
  if (second) return (first.charAt(0) + second.charAt(0)).toUpperCase();
  return first.slice(0, 2).toUpperCase();
}

export function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

// ---------------------------------------------------------------- esfuerzo por cliente

export interface ClientEffort {
  /** id del cliente, "manual:<texto>" para clientes escritos a mano o "none" sin cliente. */
  key: string;
  label: string;
  seconds: number;
  /** Porcentaje del total (0–100, redondeado). */
  pct: number;
}

/**
 * Tiempo registrado en el sprint agrupado por cliente, de mayor a menor.
 * Los clientes escritos a mano se agrupan por texto (sin distinguir mayúsculas ni tildes).
 * Con `max`, los menores se agrupan en "Otros".
 */
export function effortByClient(
  tasks: ReadonlyArray<Pick<TaskDTO, 'assignees' | 'clientId' | 'project'>>,
  opts: { userId: string | null; clientNames: Readonly<Record<string, string>>; max?: number },
): ClientEffort[] {
  const acc = new Map<string, { label: string; seconds: number }>();
  for (const t of tasks) {
    const secs = realSeconds(t, opts.userId);
    if (secs <= 0) continue;
    let key: string;
    let label: string;
    if (t.clientId) {
      key = t.clientId;
      label = opts.clientNames[t.clientId] ?? (t.project || 'Cliente archivado');
    } else if (t.project.trim()) {
      key = `manual:${t.project.trim().toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '')}`;
      label = t.project.trim();
    } else {
      key = 'none';
      label = 'Sin cliente';
    }
    const cur = acc.get(key);
    if (cur) cur.seconds += secs;
    else acc.set(key, { label, seconds: secs });
  }
  let list = [...acc.entries()].map(([key, v]) => ({ key, label: v.label, seconds: v.seconds })).sort((a, b) => b.seconds - a.seconds || a.label.localeCompare(b.label, 'es'));
  if (opts.max && list.length > opts.max) {
    const rest = list.slice(opts.max - 1);
    list = [...list.slice(0, opts.max - 1), { key: 'others', label: `Otros (${rest.length})`, seconds: rest.reduce((x, r) => x + r.seconds, 0) }];
  }
  const total = list.reduce((x, r) => x + r.seconds, 0);
  return list.map((r) => ({ ...r, pct: total ? Math.round((r.seconds / total) * 100) : 0 }));
}
