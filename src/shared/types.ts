// Tipos de dominio compartidos entre cliente y servidor.

export type TaskStatus = 'todo' | 'doing' | 'review' | 'blocked' | 'done' | 'closed';
export type Priority = 'alta' | 'media' | 'baja';
export type TaskType = 'plan' | 'extra';
export type Role = 'admin' | 'member';
export type ViewMode = 'lista' | 'tablero' | 'carga';
export type TimeSource = 'timer' | 'quick' | 'manual' | 'adjust' | 'seed';

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  firstName: string;
  initials: string;
  color: string;
  role: Role;
  jobTitle: string;
  inTeam: boolean;
  active: boolean;
}

export interface AssigneeDTO {
  userId: string;
  estimateMinutes: number;
  /** Tiempo registrado en este sprint. */
  realSeconds: number;
  /** Tiempo que la persona registró en esta misma tarea en sprints anteriores. */
  priorSeconds: number;
}

export interface ClientDTO {
  id: string;
  name: string;
  active: boolean;
  createdBy: string | null;
  createdAt: string;
}

export interface TimeEntryDTO {
  id: number;
  taskId: string;
  weekId: string;
  userId: string;
  seconds: number;
  source: TimeSource;
  createdBy: string | null;
  createdAt: string;
  /** Se puede borrar (corrección): registro de este sprint hecho por la persona o por Coordinación. */
  canDelete: boolean;
}

export interface TaskDTO {
  id: string;
  weekId: string;
  type: TaskType;
  name: string;
  description: string;
  /** Cliente del catálogo; si es null, `project` guarda el cliente escrito a mano. */
  clientId: string | null;
  project: string;
  requestedBy: string;
  status: TaskStatus;
  priority: Priority;
  progress: number;
  dueDate: string | null;
  carriedFromWeek: string | null;
  movedToWeek: string | null;
  delayByTaskId: string | null;
  delayReason: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  assignees: AssigneeDTO[];
  /** Semanas (sprints) por las que ha pasado la tarea, de la más antigua a la actual. */
  sprintTrail: string[];
  /** Tiempo total registrado en sprints anteriores (todas las personas). */
  priorSeconds: number;
}

export interface WeekDTO {
  id: string;
  isoYear: number;
  isoWeek: number;
  monday: string;
  /** Nombre visible del sprint ("Sprint 0", "Sprint 1", … o el que ponga Coordinación). */
  name: string;
  createdAt: string;
}

export interface PendingTaskDTO {
  id: string;
  name: string;
  status: TaskStatus;
  leftMinutes: number;
}

export interface WeekResponse {
  weekId: string;
  exists: boolean;
  week: WeekDTO | null;
  tasks: TaskDTO[];
  previous: { weekId: string; pending: PendingTaskDTO[] } | null;
  canCreate: boolean;
  /** El sprint aún no existe pero admite tareas en borrador (hasta PLAN_AHEAD_WEEKS adelante). */
  canPlan: boolean;
}

export interface TimerDTO {
  taskId: string;
  userId: string;
  weekId: string;
  taskName: string;
  startedAt: string;
}

export interface SettingsDTO {
  capacityHours: number;
  defaultView: ViewMode;
}

export interface BootstrapDTO {
  user: UserDTO;
  csrfToken: string;
  today: string;
  serverNow: string;
  currentWeekId: string;
  settings: SettingsDTO;
  team: UserDTO[];
  weeks: string[];
  /** Nombre del sprint de cada semana con tablero. */
  weekNames: Record<string, string>;
  /** Semanas futuras (sin sprint) que ya tienen tareas en borrador. */
  plannedWeeks: string[];
  clients: ClientDTO[];
  timer: TimerDTO | null;
}

export interface AuditEntryDTO {
  id: number;
  userId: string | null;
  userName: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  details: string;
  createdAt: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
}
