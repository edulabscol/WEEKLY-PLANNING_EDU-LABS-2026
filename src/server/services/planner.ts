import { randomUUID } from 'node:crypto';
import { DEFAULT_PROGRESS, isFinished, PLAN_AHEAD_WEEKS } from '../../shared/constants.ts';
import { applyStatusProgressRules, carryEstimateMinutes, pendingLeftMinutes } from '../../shared/rules.ts';
import type { TaskDTO, TaskStatus, TimeEntryDTO, TimerDTO, WeekResponse } from '../../shared/types.ts';
import type { createTaskSchema, Infer, updateTaskSchema } from '../../shared/validation.ts';
import { addWeeks, compareWeekIds, mondayOf, parseWeekId, weekIdOf } from '../../shared/weeks.ts';
import { conflict, forbidden, notFound, unprocessable, validationError } from '../http/errors.ts';
import { type TaskChanges, type TaskRecord, toTaskDTO } from '../repositories/tasks.ts';
import { type Actor, isAdmin, type ServiceContext } from './context.ts';

type CreateTaskInput = Infer<typeof createTaskSchema>;
type UpdateTaskInput = Infer<typeof updateTaskSchema>;

// =============================================================== semanas

export class WeeksService {
  readonly #ctx: ServiceContext;
  constructor(ctx: ServiceContext) {
    this.#ctx = ctx;
  }

  currentWeekId(): string {
    return weekIdOf(this.#ctx.today());
  }

  listIds(): Promise<string[]> {
    return this.#ctx.weeks.listIds();
  }

  plannedIds(): Promise<string[]> {
    return this.#ctx.weeks.plannedIds();
  }

  /**
   * Borradores: se pueden dejar tareas en los próximos PLAN_AHEAD_WEEKS sprints que aún no existen,
   * contados desde el último sprint creado (o desde la semana actual, si es posterior).
   */
  async planRule(weekId: string): Promise<{ allowed: boolean; reason: string }> {
    if (await this.#ctx.weeks.get(weekId)) return { allowed: false, reason: 'El sprint ya existe.' };
    const latest = await this.#ctx.weeks.latest();
    const current = this.currentWeekId();
    const base = latest && compareWeekIds(latest.id, current) > 0 ? latest.id : current;
    if (compareWeekIds(weekId, base) > 0 && compareWeekIds(weekId, addWeeks(base, PLAN_AHEAD_WEEKS)) <= 0) return { allowed: true, reason: '' };
    return { allowed: false, reason: `Solo se pueden dejar tareas en borrador para los próximos ${PLAN_AHEAD_WEEKS} sprints.` };
  }

  names(): Promise<Record<string, string>> {
    return this.#ctx.weeks.names();
  }

  /** Cambia el nombre visible del sprint. Solo Coordinación. */
  async renameWeek(weekId: string, name: string, actor: Actor): Promise<WeekResponse> {
    if (!isAdmin(actor)) throw forbidden('Solo Coordinación puede cambiar el nombre del sprint.');
    parseWeekId(weekId);
    const ctx = this.#ctx;
    await ctx.db.transaction(async () => {
      const before = await ctx.weeks.get(weekId);
      if (!before) throw notFound('La semana aún no tiene tablero.');
      await ctx.weeks.rename(weekId, name);
      await ctx.record({ userId: actor.user.id, action: 'week.rename', entity: 'week', entityId: weekId, details: { from: before.name, to: name }, ip: actor.ip });
    });
    return this.getWeek(weekId, actor);
  }

  /** Regla: se crea la semana siguiente a la última existente, o la semana actual si es posterior. */
  async creationRule(weekId: string): Promise<{ allowed: boolean; reason: string }> {
    if (await this.#ctx.weeks.get(weekId)) return { allowed: false, reason: 'La semana ya tiene tablero.' };
    const latest = await this.#ctx.weeks.latest();
    const current = this.currentWeekId();
    if (!latest) return weekId === current ? { allowed: true, reason: '' } : { allowed: false, reason: 'El primer tablero debe ser el de la semana actual.' };
    if (weekId === addWeeks(latest.id, 1)) return { allowed: true, reason: '' };
    if (weekId === current && compareWeekIds(current, latest.id) > 0) return { allowed: true, reason: '' };
    return { allowed: false, reason: 'Solo se puede crear el tablero de la semana siguiente a la última o el de la semana actual.' };
  }

  async getWeek(weekId: string, actor: Actor): Promise<WeekResponse> {
    parseWeekId(weekId);
    const week = (await this.#ctx.weeks.get(weekId)) ?? null;
    if (week) {
      return { weekId, exists: true, week, tasks: (await this.#ctx.tasks.listByWeek(weekId)).map(toTaskDTO), previous: null, canCreate: false, canPlan: false };
    }
    const prev = await this.#ctx.weeks.latestBefore(mondayOf(weekId));
    const pending = prev
      ? (await this.#ctx.tasks.listByWeek(prev.id)).filter((t) => !isFinished(t.status)).map((t) => ({ id: t.id, name: t.name, status: t.status, leftMinutes: pendingLeftMinutes(t) }))
      : [];
    // Tareas en borrador del sprint futuro (si las hay).
    const drafts = (await this.#ctx.weeks.isDraft(weekId)) ? (await this.#ctx.tasks.listByWeek(weekId)).map(toTaskDTO) : [];
    return {
      weekId,
      exists: false,
      week: null,
      tasks: drafts,
      previous: prev ? { weekId: prev.id, pending } : null,
      canCreate: isAdmin(actor) && (await this.creationRule(weekId)).allowed,
      canPlan: (await this.planRule(weekId)).allowed,
    };
  }

  /** Crea el tablero; con carry=true trae las tareas no completadas de la semana anterior. */
  async createWeek(weekId: string, carry: boolean, actor: Actor): Promise<WeekResponse> {
    if (!isAdmin(actor)) throw forbidden('Solo Coordinación puede crear el tablero de la semana.');
    const ctx = this.#ctx;
    const { year, week } = parseWeekId(weekId);
    const monday = mondayOf(weekId);
    const now = ctx.nowIso();
    await ctx.db.transaction(async () => {
      // Serializa la creación de semanas para que dos coordinadores no creen la misma a la vez.
      await ctx.db.lockForTransaction(727_274_002);
      const rule = await this.creationRule(weekId);
      if (!rule.allowed) throw (await ctx.weeks.get(weekId)) ? conflict(rule.reason) : unprocessable(rule.reason);
      await ctx.weeks.insert({ id: weekId, isoYear: year, isoWeek: week, monday, createdBy: actor.user.id }, now);
      const prev = carry ? await ctx.weeks.latestBefore(monday) : undefined;
      let carried = 0;
      if (prev) {
        for (const t of (await ctx.tasks.listByWeek(prev.id)).filter((x) => !isFinished(x.status))) {
          const id = randomUUID();
          await ctx.tasks.insert(
            {
              id,
              weekId,
              type: 'plan',
              name: t.name,
              description: t.description,
              clientId: t.clientId,
              project: t.project,
              requestedBy: t.requestedBy,
              status: t.status,
              priority: t.priority,
              progress: t.progress,
              dueDate: t.dueDate,
              carriedFromWeek: prev.id,
              carriedFromTask: t.id,
              createdBy: actor.user.id,
            },
            now,
          );
          for (const a of t.assignees) await ctx.tasks.insertAssignee(id, a.userId, carryEstimateMinutes(a), now);
          await ctx.tasks.update(t.id, { movedToWeek: weekId }, now);
          carried++;
        }
      }
      await ctx.record({ userId: actor.user.id, action: 'week.create', entity: 'week', entityId: weekId, details: { carry, carried, from: prev?.id ?? null }, ip: actor.ip });
    });
    return this.getWeek(weekId, actor);
  }
}

// =============================================================== tareas

export interface StoppedTimer {
  taskId: string;
  userId: string;
  seconds: number;
  capped: boolean;
  task: TaskDTO;
}

export class TasksService {
  readonly #ctx: ServiceContext;
  constructor(ctx: ServiceContext) {
    this.#ctx = ctx;
  }

  async #get(id: string, includeDeleted = false): Promise<TaskRecord> {
    const t = await this.#ctx.tasks.findById(id, { includeDeleted });
    if (!t) throw notFound('La tarea no existe o fue eliminada.');
    return t;
  }

  async #dto(id: string): Promise<TaskDTO> {
    return toTaskDTO(await this.#get(id));
  }

  async #assertAssignable(userId: string): Promise<void> {
    const u = await this.#ctx.users.findById(userId);
    if (!u || !u.active) throw validationError({ userId: 'La persona no existe o está inactiva.' });
  }

  #assertCanLogTimeFor(actor: Actor, userId: string): void {
    if (!isAdmin(actor) && actor.user.id !== userId) throw forbidden('Solo puedes registrar tu propio tiempo.');
  }

  /** Las tareas en borrador (sprint aún no creado) no admiten registro de tiempo. */
  async #assertSprintExists(t: Pick<TaskRecord, 'weekId'>): Promise<void> {
    if (await this.#ctx.weeks.isDraft(t.weekId)) throw unprocessable('Esta tarea está en borrador: podrás registrar tiempo cuando se cree el sprint.');
  }

  /** Normaliza cliente: elegir uno del catálogo limpia el texto manual, y escribir uno a mano quita el del catálogo. */
  async #clientFields(input: { clientId?: string | null; project?: string }, current: { clientId: string | null } | null): Promise<{ clientId?: string | null; project?: string }> {
    const out: { clientId?: string | null; project?: string } = {};
    if (input.clientId) {
      const c = await this.#ctx.clients.findById(input.clientId);
      if (!c || (!c.active && c.id !== current?.clientId)) throw validationError({ clientId: 'El cliente no existe o está archivado.' });
      out.clientId = c.id;
      out.project = '';
      return out;
    }
    if (input.clientId === null) out.clientId = null;
    if (input.project !== undefined) {
      out.project = input.project;
      if (input.project) out.clientId = null;
    }
    return out;
  }

  #assertCanDelete(actor: Actor, t: TaskRecord): void {
    if (!isAdmin(actor) && t.createdBy !== actor.user.id) throw forbidden('Solo quien creó la tarea o Coordinación pueden eliminarla.');
  }

  async create(weekId: string, input: CreateTaskInput, actor: Actor): Promise<TaskDTO> {
    const ctx = this.#ctx;
    let draftWeek = false;
    if (!(await ctx.weeks.get(weekId))) {
      // Sprint futuro aún sin crear: la tarea queda en borrador (planeación anticipada).
      const plan = await new WeeksService(ctx).planRule(weekId);
      if (!plan.allowed) throw notFound(`La semana aún no tiene tablero. ${plan.reason}`);
      draftWeek = true;
    }
    const status: TaskStatus = draftWeek ? 'todo' : (input.status ?? 'todo');
    const sp = applyStatusProgressRules({ status, progress: draftWeek ? 0 : (input.progress ?? DEFAULT_PROGRESS[status]) }, {});
    const fixed = sp.status !== 'closed' && (sp.status === 'done' || sp.progress === 100) ? { status: 'done' as const, progress: 100 } : sp;
    const client = await this.#clientFields({ clientId: input.clientId ?? null, project: input.project ?? '' }, null);
    const assignees = input.assignees ?? [];
    if (new Set(assignees.map((a) => a.userId)).size !== assignees.length) throw validationError({ assignees: 'Hay responsables repetidos.' });
    for (const a of assignees) await this.#assertAssignable(a.userId);
    const id = randomUUID();
    const now = ctx.nowIso();
    await ctx.db.transaction(async () => {
      if (draftWeek) {
        const { year, week } = parseWeekId(weekId);
        await ctx.weeks.ensureDraft({ id: weekId, isoYear: year, isoWeek: week, monday: mondayOf(weekId), createdBy: actor.user.id }, now);
      }
      await ctx.tasks.insert(
        {
          id,
          weekId,
          type: input.type,
          name: input.name,
          description: input.description ?? '',
          clientId: client.clientId ?? null,
          project: client.project ?? '',
          requestedBy: input.type === 'extra' ? (input.requestedBy ?? '') : '',
          status: fixed.status,
          priority: input.priority ?? 'media',
          progress: fixed.progress,
          dueDate: input.dueDate ?? null,
          carriedFromWeek: null,
          carriedFromTask: null,
          createdBy: actor.user.id,
        },
        now,
      );
      for (const a of assignees) await ctx.tasks.insertAssignee(id, a.userId, a.estimateMinutes, now);
      await ctx.record({ userId: actor.user.id, action: 'task.create', entity: 'task', entityId: id, details: { weekId, type: input.type, name: input.name, ...(draftWeek ? { draft: true } : {}) }, ip: actor.ip });
    });
    return this.#dto(id);
  }

  async update(id: string, input: UpdateTaskInput, actor: Actor): Promise<TaskDTO> {
    const ctx = this.#ctx;
    const t = await this.#get(id);
    const { clientId: _c, project: _p, ...rest } = input;
    const changes: TaskChanges = { ...rest, ...(await this.#clientFields(input, t)) };
    if (input.status !== undefined || input.progress !== undefined) {
      const patch: { status?: TaskStatus; progress?: number } = {};
      if (input.status !== undefined) patch.status = input.status;
      if (input.progress !== undefined) patch.progress = input.progress;
      const sp = applyStatusProgressRules({ status: t.status, progress: t.progress }, patch);
      changes.status = sp.status;
      changes.progress = sp.progress;
    }
    if (input.delayByTaskId) {
      if (input.delayByTaskId === id) throw validationError({ delayByTaskId: 'Una tarea no puede justificar su propio retraso.' });
      const ref = await ctx.tasks.findById(input.delayByTaskId);
      if (!ref || ref.weekId !== t.weekId || ref.type !== 'extra') throw validationError({ delayByTaskId: 'Selecciona una tarea adicional de la misma semana.' });
    }
    await ctx.db.transaction(async () => {
      await ctx.tasks.update(id, changes, ctx.nowIso());
      const fields = Object.keys(input);
      await ctx.record({ userId: actor.user.id, action: 'task.update', entity: 'task', entityId: id, details: { fields, ...(changes.status && changes.status !== t.status ? { status: [t.status, changes.status] } : {}) }, ip: actor.ip });
    });
    return this.#dto(id);
  }

  async delete(id: string, actor: Actor): Promise<void> {
    const ctx = this.#ctx;
    const t = await this.#get(id);
    this.#assertCanDelete(actor, t);
    await ctx.db.transaction(async () => {
      await ctx.timers.deleteByTask(id);
      await ctx.tasks.setDeleted(id, ctx.nowIso(), ctx.nowIso());
      await ctx.record({ userId: actor.user.id, action: 'task.delete', entity: 'task', entityId: id, details: { name: t.name }, ip: actor.ip });
    });
  }

  async restore(id: string, actor: Actor): Promise<TaskDTO> {
    const ctx = this.#ctx;
    const t = await this.#get(id, true);
    if (!t.deletedAt) throw conflict('La tarea no está eliminada.');
    this.#assertCanDelete(actor, t);
    await ctx.db.transaction(async () => {
      await ctx.tasks.setDeleted(id, null, ctx.nowIso());
      await ctx.record({ userId: actor.user.id, action: 'task.restore', entity: 'task', entityId: id, ip: actor.ip });
    });
    return this.#dto(id);
  }

  /** Agrega o actualiza un responsable. realSeconds fija el total real (crea un ajuste). */
  async upsertAssignee(taskId: string, userId: string, input: { estimateMinutes?: number; realSeconds?: number }, actor: Actor): Promise<TaskDTO> {
    const ctx = this.#ctx;
    await this.#get(taskId);
    await this.#assertAssignable(userId);
    if (input.realSeconds !== undefined) {
      this.#assertCanLogTimeFor(actor, userId);
      await this.#assertSprintExists(await this.#get(taskId));
    }
    const now = ctx.nowIso();
    await ctx.db.transaction(async () => {
      const existing = await ctx.tasks.getAssignee(taskId, userId);
      if (!existing) await ctx.tasks.insertAssignee(taskId, userId, input.estimateMinutes ?? 60, now);
      else if (input.estimateMinutes !== undefined) await ctx.tasks.updateEstimate(taskId, userId, input.estimateMinutes);
      if (input.realSeconds !== undefined) {
        const delta = input.realSeconds - (existing?.realSeconds ?? 0);
        if (delta !== 0) await ctx.tasks.addTime({ taskId, userId, seconds: delta, source: 'adjust', createdBy: actor.user.id }, now);
      }
      await ctx.tasks.update(taskId, {}, now);
      await ctx.record({ userId: actor.user.id, action: existing ? 'assignee.update' : 'assignee.add', entity: 'task', entityId: taskId, details: { userId, ...input }, ip: actor.ip });
    });
    return this.#dto(taskId);
  }

  async removeAssignee(taskId: string, userId: string, actor: Actor): Promise<TaskDTO> {
    const ctx = this.#ctx;
    await this.#get(taskId);
    const a = await ctx.tasks.getAssignee(taskId, userId);
    if (!a) throw notFound('La persona no es responsable de esta tarea.');
    if (a.realSeconds > 0) this.#assertCanLogTimeFor(actor, userId);
    await ctx.db.transaction(async () => {
      await ctx.tasks.deleteAssignee(taskId, userId);
      await ctx.record({ userId: actor.user.id, action: 'assignee.remove', entity: 'task', entityId: taskId, details: { userId, estimateMinutes: a.estimateMinutes, realSeconds: a.realSeconds }, ip: actor.ip });
    });
    return this.#dto(taskId);
  }

  async addTime(taskId: string, input: { userId: string; minutes: number; source: 'quick' | 'manual' }, actor: Actor): Promise<TaskDTO> {
    const ctx = this.#ctx;
    const t = await this.#get(taskId);
    this.#assertCanLogTimeFor(actor, input.userId);
    await this.#assertSprintExists(t);
    if (!(await ctx.tasks.getAssignee(taskId, input.userId))) throw validationError({ userId: 'La persona no es responsable de esta tarea.' });
    await ctx.db.transaction(async () => {
      await ctx.tasks.addTime({ taskId, userId: input.userId, seconds: input.minutes * 60, source: input.source, createdBy: actor.user.id }, ctx.nowIso());
      await ctx.record({ userId: actor.user.id, action: 'time.add', entity: 'task', entityId: taskId, details: { userId: input.userId, minutes: input.minutes, source: input.source }, ip: actor.ip });
    });
    return this.#dto(taskId);
  }

  /** Historial de tiempo de la tarea, incluidos los sprints anteriores por los que pasó. */
  async timeHistory(taskId: string, actor: Actor): Promise<{ entries: TimeEntryDTO[]; totalSeconds: number }> {
    const ctx = this.#ctx;
    await this.#get(taskId);
    const rows = await ctx.tasks.listTimeEntries(await ctx.tasks.chainIds(taskId));
    const entries = rows.map((r) => ({
      id: r.id,
      taskId: r.task_id,
      weekId: r.week_id,
      userId: r.user_id,
      seconds: r.seconds,
      source: r.source,
      createdBy: r.created_by,
      createdAt: r.created_at,
      canDelete: r.task_id === taskId && (isAdmin(actor) || r.user_id === actor.user.id),
    }));
    return { entries, totalSeconds: entries.reduce((x, e) => x + e.seconds, 0) };
  }

  /** Borra un registro de tiempo de este sprint (corrección de un error). */
  async deleteTimeEntry(taskId: string, entryId: number, actor: Actor): Promise<TaskDTO> {
    const ctx = this.#ctx;
    await this.#get(taskId);
    const e = await ctx.tasks.getTimeEntry(entryId);
    if (!e || e.task_id !== taskId) throw notFound('El registro de tiempo no existe en esta tarea. Los de sprints anteriores se corrigen desde ese sprint.');
    this.#assertCanLogTimeFor(actor, e.user_id);
    await ctx.db.transaction(async () => {
      await ctx.tasks.deleteTimeEntry(entryId);
      await ctx.tasks.update(taskId, {}, ctx.nowIso());
      await ctx.record({ userId: actor.user.id, action: 'time.delete', entity: 'task', entityId: taskId, details: { userId: e.user_id, seconds: e.seconds, source: e.source, at: e.created_at }, ip: actor.ip });
    });
    return this.#dto(taskId);
  }

  // ------------------------------------------------------------- cronómetro

  async getTimer(actor: Actor): Promise<TimerDTO | null> {
    const tm = await this.#ctx.timers.getByOwner(actor.user.id);
    if (!tm) return null;
    const t = await this.#ctx.tasks.findById(tm.taskId);
    if (!t) return null;
    return { taskId: tm.taskId, userId: tm.userId, weekId: t.weekId, taskName: t.name, startedAt: tm.startedAt };
  }

  async startTimer(taskId: string, userId: string, actor: Actor): Promise<{ timer: TimerDTO; stopped: StoppedTimer | null; task: TaskDTO }> {
    const ctx = this.#ctx;
    const t = await this.#get(taskId);
    this.#assertCanLogTimeFor(actor, userId);
    if (!t.assignees.some((a) => a.userId === userId)) throw validationError({ userId: 'Asigna a la persona antes de cronometrar.' });
    await this.#assertSprintExists(t);
    const other = await ctx.timers.getByAssignment(taskId, userId);
    if (other && other.ownerId !== actor.user.id) throw conflict('Ya hay un cronómetro activo para esta persona en esta tarea.');
    const stopped = await ctx.db.transaction(async () => {
      const prev = (await ctx.timers.getByOwner(actor.user.id)) ? await this.stopTimer(actor) : null;
      await ctx.timers.insert({ ownerId: actor.user.id, taskId, userId, startedAt: ctx.nowIso() });
      if (t.status === 'todo') await ctx.tasks.update(taskId, applyStatusProgressRules(t, { status: 'doing' }), ctx.nowIso());
      await ctx.record({ userId: actor.user.id, action: 'timer.start', entity: 'task', entityId: taskId, details: { userId }, ip: actor.ip });
      return prev;
    });
    const timer = await this.getTimer(actor);
    if (!timer) throw new Error('No se pudo iniciar el cronómetro.');
    return { timer, stopped, task: await this.#dto(taskId) };
  }

  async stopTimer(actor: Actor): Promise<StoppedTimer> {
    const ctx = this.#ctx;
    const tm = await ctx.timers.getByOwner(actor.user.id);
    if (!tm) throw conflict('No hay un cronómetro activo.');
    const elapsed = Math.floor((ctx.clock.now().getTime() - new Date(tm.startedAt).getTime()) / 1000);
    const capped = elapsed > ctx.config.timerMaxSeconds;
    const seconds = Math.max(1, Math.min(elapsed, ctx.config.timerMaxSeconds));
    await ctx.db.transaction(async () => {
      await ctx.timers.deleteByOwner(actor.user.id);
      await ctx.tasks.addTime({ taskId: tm.taskId, userId: tm.userId, seconds, source: 'timer', createdBy: actor.user.id }, ctx.nowIso());
      await ctx.tasks.update(tm.taskId, {}, ctx.nowIso());
      await ctx.record({ userId: actor.user.id, action: 'timer.stop', entity: 'task', entityId: tm.taskId, details: { userId: tm.userId, seconds, capped }, ip: actor.ip });
    });
    return { taskId: tm.taskId, userId: tm.userId, seconds, capped, task: await this.#dto(tm.taskId) };
  }
}
