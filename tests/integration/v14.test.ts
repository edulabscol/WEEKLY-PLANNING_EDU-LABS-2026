import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createDatabase, dialectOf, migrate } from '../../src/server/db/database.ts';
import { migrationsFor } from '../../src/server/db/migrations.ts';
import type { BootstrapDTO, ClientDTO, TaskDTO, TimeEntryDTO, WeekResponse } from '../../src/shared/types.ts';
import { ADMIN, type Client, createTestDatabase, dropTestDatabase, loggedIn, RUBEN, startServer, type TestServer, YERSON } from './helpers.ts';

// Hoy (pruebas) = 2026-11-05 → sprint actual 2026-W45 ("Sprint 1"); 2026-W44 es "Sprint 0".

const userId = async (c: Client): Promise<string> => (await c.get<BootstrapDTO>('/api/bootstrap')).body.user.id;
const week = async (c: Client, id: string): Promise<WeekResponse> => (await c.get<WeekResponse>(`/api/weeks/${id}`)).body;
const byName = (w: WeekResponse, name: string): TaskDTO => {
  const t = w.tasks.find((x) => x.name === name);
  if (!t) throw new Error(`No está la tarea ${name}`);
  return t;
};

describe('v1.4 · clientes', () => {
  let s: TestServer;
  let admin: Client;
  let ye: Client;
  let ru: Client;
  before(async () => {
    s = await startServer();
    admin = await loggedIn(s.url, ADMIN);
    ye = await loggedIn(s.url, YERSON);
    ru = await loggedIn(s.url, RUBEN);
  });
  after(async () => s.close());

  it('el catálogo llega en el arranque y los datos de ejemplo ya usan clientes', async () => {
    const boot = (await ye.get<BootstrapDTO>('/api/bootstrap')).body;
    assert.ok(boot.clients.some((c) => c.name === 'FUCS'));
    const w = await week(ye, '2026-W45');
    const fucs = boot.clients.find((c) => c.name === 'FUCS');
    assert.equal(byName(w, 'Storyboard Módulo 4').clientId, fucs?.id);
    assert.equal(byName(w, 'Storyboard Módulo 4').project, '');
  });

  it('cualquier colaborador agrega clientes; no se repiten nombres (sin distinguir mayúsculas)', async () => {
    const r = await ye.post<ClientDTO>('/api/clients', { name: '  Universidad Nueva  ' });
    assert.equal(r.status, 201);
    assert.equal(r.body.name, 'Universidad Nueva');
    assert.equal((await ru.post('/api/clients', { name: 'universidad nueva' })).status, 409);
    assert.equal((await ru.post('/api/clients', { name: '' })).status, 422);
    assert.equal((await ru.post('/api/clients', { name: 'x'.repeat(121) })).status, 422);
    const list = (await ru.get<{ clients: ClientDTO[] }>('/api/clients')).body.clients;
    assert.ok(list.some((c) => c.id === r.body.id));
  });

  it('quien lo creó o Coordinación lo editan o archivan; otro colaborador no', async () => {
    const c = (await ye.post<ClientDTO>('/api/clients', { name: 'Cliente Temporal' })).body;
    assert.equal((await ru.patch(`/api/clients/${c.id}`, { name: 'Otro' })).status, 403);
    assert.equal((await ye.patch<ClientDTO>(`/api/clients/${c.id}`, { name: 'Cliente Temporal SAS' })).body.name, 'Cliente Temporal SAS');
    assert.equal((await admin.patch<ClientDTO>(`/api/clients/${c.id}`, { active: false })).body.active, false);
    assert.equal((await ye.patch(`/api/clients/${c.id}`, { name: 'FUCS' })).status, 409, 'no puede tomar el nombre de otro');
    assert.equal((await ye.patch(`/api/clients/${c.id}`, {})).status, 422);
    assert.equal((await ye.patch('/api/clients/00000000-0000-4000-8000-000000000000', { active: true })).status, 404);
  });

  it('la tarea usa un cliente del catálogo o uno escrito a mano (excluyentes)', async () => {
    const clients = (await ye.get<{ clients: ClientDTO[] }>('/api/clients')).body.clients;
    const heel = clients.find((c) => c.name === 'Heel');
    const archived = clients.find((c) => !c.active);
    assert.ok(heel && archived);
    const created = await ye.post<TaskDTO>('/api/weeks/2026-W45/tasks', { type: 'plan', name: 'Con cliente', clientId: heel.id });
    assert.equal(created.status, 201);
    assert.equal(created.body.clientId, heel.id);
    const manual = await ye.patch<TaskDTO>(`/api/tasks/${created.body.id}`, { project: 'Cliente a mano' });
    assert.equal(manual.body.clientId, null, 'escribir a mano quita el del catálogo');
    assert.equal(manual.body.project, 'Cliente a mano');
    const back = await ye.patch<TaskDTO>(`/api/tasks/${created.body.id}`, { clientId: heel.id });
    assert.equal(back.body.clientId, heel.id);
    assert.equal(back.body.project, '', 'elegir del catálogo limpia el texto a mano');
    assert.equal((await ye.patch(`/api/tasks/${created.body.id}`, { clientId: archived.id })).status, 422, 'no se asignan clientes archivados');
    assert.equal((await ye.patch(`/api/tasks/${created.body.id}`, { clientId: 'nope' })).status, 422);
    const none = await ye.patch<TaskDTO>(`/api/tasks/${created.body.id}`, { clientId: null });
    assert.equal(none.body.clientId, null);
  });
});

describe('v1.4 · estado Cerrada', () => {
  let s: TestServer;
  let admin: Client;
  before(async () => {
    s = await startServer();
    admin = await loggedIn(s.url, ADMIN);
  });
  after(async () => s.close());

  it('cerrar conserva el avance, finaliza la tarea y no pasa al siguiente sprint', async () => {
    const w = await week(admin, '2026-W45');
    const t = byName(w, 'Storyboard Módulo 4');
    const r = await admin.patch<TaskDTO>(`/api/tasks/${t.id}`, { status: 'closed' });
    assert.equal(r.status, 200);
    assert.equal(r.body.status, 'closed');
    assert.equal(r.body.progress, t.progress);
    const next = await week(admin, '2026-W46');
    assert.ok(!next.previous?.pending.some((p) => p.id === t.id), 'no aparece como pendiente');
    const created = (await admin.post<WeekResponse>('/api/weeks', { weekId: '2026-W46', carry: true })).body;
    assert.ok(!created.tasks.some((x) => x.name === 'Storyboard Módulo 4'), 'no se arrastra');
    assert.ok(created.tasks.length > 0, 'las demás pendientes sí se arrastran');
  });
});

describe('v1.4 · tiempo acumulado entre sprints e historial', () => {
  let s: TestServer;
  let admin: Client;
  let ye: Client;
  let ru: Client;
  before(async () => {
    s = await startServer();
    admin = await loggedIn(s.url, ADMIN);
    ye = await loggedIn(s.url, YERSON);
    ru = await loggedIn(s.url, RUBEN);
  });
  after(async () => s.close());

  it('la tarea que viene del sprint anterior conserva la suma y sabe por qué sprints pasó', async () => {
    const prevTask = byName(await week(ye, '2026-W44'), 'Diseño de evaluación final Módulo 2');
    const cur = byName(await week(ye, '2026-W45'), 'Diseño de evaluación final Módulo 2');
    const yeId = await userId(ye);
    const prevYe = prevTask.assignees.find((a) => a.userId === yeId)?.realSeconds ?? 0;
    assert.deepEqual(cur.sprintTrail, ['2026-W44', '2026-W45']);
    assert.equal(cur.priorSeconds, prevTask.priorSeconds + prevTask.assignees.reduce((x, a) => x + a.realSeconds, 0));
    assert.equal(cur.assignees.find((a) => a.userId === yeId)?.priorSeconds, prevYe);
    // Al crear el sprint siguiente la cadena crece a 3 sprints.
    const w46 = (await admin.post<WeekResponse>('/api/weeks', { weekId: '2026-W46', carry: true })).body;
    const again = byName(w46, 'Diseño de evaluación final Módulo 2');
    assert.deepEqual(again.sprintTrail, ['2026-W44', '2026-W45', '2026-W46']);
    const curTotal = cur.priorSeconds + cur.assignees.reduce((x, a) => x + a.realSeconds, 0);
    assert.equal(again.priorSeconds, curTotal, 'suma lo de los dos sprints anteriores');
    assert.equal(again.assignees.reduce((x, a) => x + a.realSeconds, 0), 0, 'en el sprint nuevo empieza en 0 lo de este sprint');
  });

  it('registrar suma al acumulado y el historial muestra cada registro con fecha, persona y sprint', async () => {
    const t = byName(await week(ye, '2026-W46'), 'Diseño de evaluación final Módulo 2');
    const yeId = await userId(ye);
    await ye.post<TaskDTO>(`/api/tasks/${t.id}/time`, { userId: yeId, minutes: 120, source: 'manual' });
    const after = (await ye.post<TaskDTO>(`/api/tasks/${t.id}/time`, { userId: yeId, minutes: 90, source: 'quick' })).body;
    assert.equal(after.assignees.find((a) => a.userId === yeId)?.realSeconds, 210 * 60);
    const h = (await ye.get<{ entries: TimeEntryDTO[]; totalSeconds: number }>(`/api/tasks/${t.id}/time`)).body;
    assert.equal(h.totalSeconds, after.priorSeconds + 210 * 60, 'total = sprints anteriores + este sprint');
    assert.deepEqual([...new Set(h.entries.map((e) => e.weekId))].sort(), ['2026-W44', '2026-W45', '2026-W46'].filter((w) => h.entries.some((e) => e.weekId === w)));
    const newest = h.entries[0];
    assert.equal(newest?.seconds, 90 * 60, 'del más reciente al más antiguo');
    assert.equal(newest?.source, 'quick');
    assert.equal(newest?.weekId, '2026-W46');
    assert.ok(newest?.canDelete, 'su propio registro de este sprint se puede corregir');
    assert.ok(h.entries.filter((e) => e.weekId !== '2026-W46').every((e) => !e.canDelete), 'los de sprints anteriores no se borran desde aquí');
  });

  it('borrar un registro: solo el propio (o Coordinación) y solo de este sprint', async () => {
    const t = byName(await week(ye, '2026-W46'), 'Diseño de evaluación final Módulo 2');
    const h = (await ye.get<{ entries: TimeEntryDTO[] }>(`/api/tasks/${t.id}/time`)).body.entries;
    const mine = h.find((e) => e.weekId === '2026-W46');
    const old = h.find((e) => e.weekId !== '2026-W46');
    assert.ok(mine && old);
    assert.equal((await ru.del(`/api/tasks/${t.id}/time/${mine.id}`)).status, 403, 'otra persona no');
    assert.equal((await ye.del(`/api/tasks/${t.id}/time/${old.id}`)).status, 404, 'uno de un sprint anterior no');
    assert.equal((await ye.del(`/api/tasks/${t.id}/time/abc`)).status, 400);
    const r = await ye.del<TaskDTO>(`/api/tasks/${t.id}/time/${mine.id}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.assignees.reduce((x, a) => x + a.realSeconds, 0), 120 * 60);
    assert.equal((await ye.del(`/api/tasks/${t.id}/time/${mine.id}`)).status, 404, 'ya no existe');
  });
});

describe('v1.4 · borradores de sprints futuros', () => {
  let s: TestServer;
  let admin: Client;
  let ye: Client;
  before(async () => {
    s = await startServer();
    admin = await loggedIn(s.url, ADMIN);
    ye = await loggedIn(s.url, YERSON);
  });
  after(async () => s.close());

  it('se pueden dejar tareas hasta 4 sprints adelante sin crearlos', async () => {
    const w46 = await week(ye, '2026-W46');
    assert.equal(w46.exists, false);
    assert.equal(w46.canPlan, true);
    assert.equal((await week(ye, '2026-W49')).canPlan, true);
    assert.equal((await week(ye, '2026-W50')).canPlan, false, 'más allá de 4 sprints no');
    assert.equal((await week(ye, '2026-W44')).canPlan, false, 'un sprint existente no es borrador');
    const yeId = await userId(ye);
    const t = await ye.post<TaskDTO>('/api/weeks/2026-W48/tasks', { type: 'plan', name: 'Kickoff cliente nuevo', status: 'done', progress: 100, assignees: [{ userId: yeId, estimateMinutes: 240 }] });
    assert.equal(t.status, 201);
    assert.equal(t.body.status, 'todo', 'en borrador empieza por hacer');
    assert.equal(t.body.progress, 0);
    assert.equal((await ye.post('/api/weeks/2026-W50/tasks', { type: 'plan', name: 'Muy lejos' })).status, 404);
    const w48 = await week(ye, '2026-W48');
    assert.equal(w48.exists, false);
    assert.deepEqual(
      w48.tasks.map((x) => x.name),
      ['Kickoff cliente nuevo'],
    );
    const boot = (await ye.get<BootstrapDTO>('/api/bootstrap')).body;
    assert.deepEqual(boot.plannedWeeks, ['2026-W48']);
    assert.deepEqual(boot.weeks, ['2026-W44', '2026-W45'], 'el borrador no cuenta como sprint');
  });

  it('una tarea en borrador no admite registro de tiempo ni cronómetro', async () => {
    const t = byName(await week(ye, '2026-W48'), 'Kickoff cliente nuevo');
    const yeId = await userId(ye);
    assert.equal((await ye.post(`/api/tasks/${t.id}/time`, { userId: yeId, minutes: 30, source: 'quick' })).status, 422);
    assert.equal((await ye.post('/api/timer/start', { taskId: t.id, userId: yeId })).status, 422);
    assert.equal((await ye.put(`/api/tasks/${t.id}/assignees/${yeId}`, { realSeconds: 600 })).status, 422);
    assert.equal((await ye.put<TaskDTO>(`/api/tasks/${t.id}/assignees/${yeId}`, { estimateMinutes: 300 })).status, 200, 'el estimado sí');
  });

  it('al crear el sprint el borrador pasa al tablero, con el número de sprint correcto', async () => {
    await ye.post('/api/weeks/2026-W46/tasks', { type: 'plan', name: 'Planeada con anticipación' });
    const created = await admin.post<WeekResponse>('/api/weeks', { weekId: '2026-W46', carry: false });
    assert.equal(created.status, 201);
    assert.equal(created.body.week?.name, 'Sprint 2');
    assert.ok(created.body.tasks.some((x) => x.name === 'Planeada con anticipación'));
    const t = byName(created.body, 'Planeada con anticipación');
    const yeId = await userId(ye);
    await ye.put(`/api/tasks/${t.id}/assignees/${yeId}`, { estimateMinutes: 60 });
    assert.equal((await ye.post(`/api/tasks/${t.id}/time`, { userId: yeId, minutes: 30, source: 'quick' })).status, 200, 'ahora sí se registra tiempo');
    // W47 sin crear y W48 con borrador: al crear W47 recibe "Sprint 3" (los borradores no cuentan).
    const w47 = (await admin.post<WeekResponse>('/api/weeks', { weekId: '2026-W47', carry: false })).body;
    assert.equal(w47.week?.name, 'Sprint 3');
    const w48 = (await admin.post<WeekResponse>('/api/weeks', { weekId: '2026-W48', carry: false })).body;
    assert.equal(w48.week?.name, 'Sprint 4');
    assert.deepEqual(
      w48.tasks.map((x) => x.name),
      ['Kickoff cliente nuevo'],
    );
    assert.deepEqual((await ye.get<BootstrapDTO>('/api/bootstrap')).body.plannedWeeks, []);
  });
});

describe('v1.4 · migración 3 sobre una base existente', () => {
  let url: string;
  before(async () => {
    url = await createTestDatabase();
  });
  after(async () => dropTestDatabase(url));

  it('agrega clientes, estado Cerrada y borradores sin perder datos', async () => {
    const db = await createDatabase({ url, poolMax: 1 });
    try {
      const all = migrationsFor(dialectOf(url));
      await migrate(
        db,
        all.filter((m) => m.id < 3),
      );
      const uid = '11111111-1111-4111-8111-111111111111';
      const tid = '22222222-2222-4222-8222-222222222222';
      await db.run("INSERT INTO users (id, email, name, color, role, password_hash) VALUES ($id, 'a@b.co', 'Ana', '#5E1A8C', 'member', 'x')", { id: uid });
      await db.run("INSERT INTO weeks (id, iso_year, iso_week, monday, name) VALUES ('2026-W45', 2026, 45, '2026-11-02', 'Sprint 0')");
      await db.run("INSERT INTO tasks (id, week_id, type, name, project, status, priority, progress) VALUES ($id, '2026-W45', 'plan', 'Vieja', 'ACME', 'doing', 'media', 50)", { id: tid });
      await db.run('INSERT INTO task_assignees (task_id, user_id, estimate_minutes) VALUES ($t, $u, 120)', { t: tid, u: uid });
      await db.run("INSERT INTO time_entries (task_id, user_id, seconds, source) VALUES ($t, $u, 3600, 'manual')", { t: tid, u: uid });
      assert.ok((await migrate(db, all)).some((m) => m.id === 3));
      const row = await db.get<{ project: string; client_id: string | null; status: string }>('SELECT project, client_id, status FROM tasks WHERE id = $id', { id: tid });
      assert.deepEqual({ ...row }, { project: 'ACME', client_id: null, status: 'doing' }, 'los datos existentes no cambian');
      assert.equal(Number((await db.get<{ s: number }>('SELECT sum(seconds) AS s FROM time_entries'))?.s), 3600);
      assert.equal(Boolean((await db.get<{ draft: boolean | number }>("SELECT draft FROM weeks WHERE id = '2026-W45'"))?.draft), false);
      await db.run("UPDATE tasks SET status = 'closed' WHERE id = $id", { id: tid });
      assert.equal((await db.get<{ progress: number }>('SELECT progress FROM tasks WHERE id = $id', { id: tid }))?.progress, 50, 'cerrada conserva su avance');
      await assert.rejects(db.run("UPDATE tasks SET status = 'otro' WHERE id = $id", { id: tid }), 'sigue validando los estados');
      await assert.rejects(db.run("UPDATE tasks SET status = 'done', progress = 40 WHERE id = $id", { id: tid }), 'completada exige 100 %');
      await db.run("INSERT INTO clients (id, name) VALUES ('33333333-3333-4333-8333-333333333333', 'ACME')");
      await assert.rejects(db.run("INSERT INTO clients (id, name) VALUES ('44444444-4444-4444-8444-444444444444', ' acme ')"), 'nombre único sin distinguir mayúsculas');
    } finally {
      await db.close();
    }
  });
});
