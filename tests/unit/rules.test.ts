import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_PROGRESS, priorityMeta, statusMeta } from '../../src/shared/constants.ts';
import {
  applyStatusProgressRules,
  carryEstimateMinutes,
  computeTeamLoad,
  computeWeekStats,
  estimateMinutes,
  filterTasks,
  firstNameOf,
  formatClock,
  formatMinutes,
  formatQuickAdd,
  formatSeconds,
  initialsOf,
  isOverdue,
  loadState,
  pendingLeftMinutes,
  realSeconds,
  sortByDue,
  sortForList,
  splitHM,
  sprintProgress,
  loadSecondsFor,
  totalSeconds,
  effortByClient,
  withLiveTimer,
} from '../../src/shared/rules.ts';
import type { TaskDTO, UserDTO } from '../../src/shared/types.ts';

function task(over: Partial<TaskDTO> & { a?: Array<[string, number, number]> } = {}): TaskDTO {
  const { a = [], ...rest } = over;
  return {
    id: Math.random().toString(36).slice(2),
    weekId: '2026-W45',
    type: 'plan',
    name: 'Tarea',
    description: '',
    clientId: null,
    project: '',
    requestedBy: '',
    status: 'todo',
    priority: 'media',
    progress: 0,
    dueDate: '2026-11-06',
    carriedFromWeek: null,
    movedToWeek: null,
    delayByTaskId: null,
    delayReason: '',
    createdBy: null,
    createdAt: '',
    updatedAt: '',
    assignees: a.map(([userId, estH, realH]) => ({ userId, estimateMinutes: estH * 60, realSeconds: realH * 3600, priorSeconds: 0 })),
    sprintTrail: ['2026-W45'],
    priorSeconds: 0,
    ...rest,
  };
}

const user = (id: string, name: string): UserDTO => ({ id, name, email: `${id}@x.co`, firstName: name, initials: name.slice(0, 2).toUpperCase(), color: '#5E1A8C', role: 'member', jobTitle: 'Colaborador', inTeam: true, active: true });

describe('formato de tiempo', () => {
  it('formatea minutos como el prototipo', () => {
    assert.equal(formatMinutes(0), '0h');
    assert.equal(formatMinutes(45), '45m');
    assert.equal(formatMinutes(60), '1h');
    assert.equal(formatMinutes(135), '2h 15m');
    assert.equal(formatMinutes(-10), '0h');
    assert.equal(formatMinutes(59.6), '1h');
    assert.equal(formatSeconds(5400), '1h 30m');
  });
  it('divide, muestra reloj y etiquetas rápidas', () => {
    assert.deepEqual(splitHM(135), [2, 15]);
    assert.deepEqual(splitHM(-5), [0, 0]);
    assert.equal(formatClock(3725), '01:02:05');
    assert.equal(formatClock(-3), '00:00:00');
    assert.equal(formatQuickAdd(15), '15 min');
    assert.equal(formatQuickAdd(120), '2 h');
  });
});

describe('reglas de estado y avance', () => {
  it('completar fija el avance en 100 %', () => {
    assert.deepEqual(applyStatusProgressRules({ status: 'doing', progress: 40 }, { status: 'done' }), { status: 'done', progress: 100 });
  });
  it('reabrir una completada usa el avance por defecto del nuevo estado', () => {
    for (const s of ['todo', 'doing', 'review', 'blocked'] as const) {
      assert.deepEqual(applyStatusProgressRules({ status: 'done', progress: 100 }, { status: s }), { status: s, progress: DEFAULT_PROGRESS[s] });
    }
  });
  it('cambiar de estado sin pasar por completada conserva el avance', () => {
    assert.deepEqual(applyStatusProgressRules({ status: 'doing', progress: 70 }, { status: 'review' }), { status: 'review', progress: 70 });
  });
  it('avance 100 % completa; bajar de 100 reabre en curso; avanzar desde por hacer pasa a en curso', () => {
    assert.deepEqual(applyStatusProgressRules({ status: 'doing', progress: 90 }, { progress: 100 }), { status: 'done', progress: 100 });
    assert.deepEqual(applyStatusProgressRules({ status: 'done', progress: 100 }, { progress: 60 }), { status: 'doing', progress: 60 });
    assert.deepEqual(applyStatusProgressRules({ status: 'todo', progress: 0 }, { progress: 20 }), { status: 'doing', progress: 20 });
    assert.deepEqual(applyStatusProgressRules({ status: 'blocked', progress: 30 }, { progress: 40 }), { status: 'blocked', progress: 40 });
    assert.deepEqual(applyStatusProgressRules({ status: 'todo', progress: 10 }, { progress: 0 }), { status: 'todo', progress: 0 });
  });
  it('con estado y avance a la vez (deshacer) respeta ambos manteniendo la consistencia', () => {
    assert.deepEqual(applyStatusProgressRules({ status: 'done', progress: 100 }, { status: 'doing', progress: 60 }), { status: 'doing', progress: 60 });
    assert.deepEqual(applyStatusProgressRules({ status: 'todo', progress: 0 }, { status: 'done', progress: 20 }), { status: 'done', progress: 100 });
    assert.deepEqual(applyStatusProgressRules({ status: 'todo', progress: 0 }, { status: 'review', progress: 100 }), { status: 'done', progress: 100 });
  });
  it('cerrar conserva el avance; una cerrada sigue cerrada salvo al llegar a 100 %', () => {
    assert.deepEqual(applyStatusProgressRules({ status: 'doing', progress: 40 }, { status: 'closed' }), { status: 'closed', progress: 40 });
    assert.deepEqual(applyStatusProgressRules({ status: 'done', progress: 100 }, { status: 'closed' }), { status: 'closed', progress: 100 });
    assert.deepEqual(applyStatusProgressRules({ status: 'closed', progress: 40 }, { progress: 60 }), { status: 'closed', progress: 60 });
    assert.deepEqual(applyStatusProgressRules({ status: 'closed', progress: 40 }, { progress: 100 }), { status: 'done', progress: 100 });
    assert.deepEqual(applyStatusProgressRules({ status: 'closed', progress: 40 }, { status: 'doing' }), { status: 'doing', progress: 40 });
    assert.deepEqual(applyStatusProgressRules({ status: 'closed', progress: 100 }, { status: 'review' }), { status: 'review', progress: DEFAULT_PROGRESS.review }, 'reabrir desde 100 % usa el avance por defecto');
    assert.deepEqual(applyStatusProgressRules({ status: 'todo', progress: 0 }, { status: 'closed', progress: 30 }), { status: 'closed', progress: 30 });
  });
  it('una cerrada no está vencida', () => {
    assert.equal(isOverdue({ status: 'closed', dueDate: '2026-01-01' }, '2026-11-05'), false);
    assert.equal(isOverdue({ status: 'blocked', dueDate: '2026-01-01' }, '2026-11-05'), true);
  });
  it('sin cambios devuelve una copia del estado actual', () => {
    const cur = { status: 'review' as const, progress: 90 };
    const r = applyStatusProgressRules(cur, {});
    assert.deepEqual(r, cur);
    assert.notEqual(r, cur);
  });
});

describe('horas, arrastre y avance del sprint', () => {
  const t = task({ a: [['ye', 6, 4], ['ru', 2, 0]] });
  it('suma estimado y real total o por persona', () => {
    assert.equal(estimateMinutes(t), 480);
    assert.equal(estimateMinutes(t, 'ye'), 360);
    assert.equal(realSeconds(t), 4 * 3600);
    assert.equal(realSeconds(t, 'ru'), 0);
  });
  it('el estimado arrastrado es lo que falta con mínimo de 1 h', () => {
    assert.equal(carryEstimateMinutes({ estimateMinutes: 360, realSeconds: 4 * 3600 }), 120);
    assert.equal(carryEstimateMinutes({ estimateMinutes: 60, realSeconds: 3 * 3600 }), 60);
    assert.equal(pendingLeftMinutes(t), 240);
    assert.equal(pendingLeftMinutes(task({ a: [['ye', 1, 5]] })), 60);
  });
  it('avance del sprint: promedio del % de cada tarea (finalizadas = 100 %)', () => {
    assert.equal(sprintProgress([]), 0);
    // Promedio simple del avance de cada tarea, sin ponderar por horas.
    assert.equal(sprintProgress([task({ progress: 100, status: 'done', a: [['ye', 3, 0]] }), task({ progress: 0, a: [['ye', 1, 0]] })]), 50);
    assert.equal(sprintProgress([task({ progress: 50 }), task({ progress: 100, status: 'done', a: [['ye', 9, 0]] })]), 75);
    // Una cerrada cuenta como finalizada (100 %) aunque su avance sea menor.
    assert.equal(sprintProgress([task({ status: 'closed', progress: 20 }), task({ status: 'doing', progress: 40 })]), 70);
  });
  it('determina vencidas', () => {
    assert.equal(isOverdue(task({ dueDate: '2026-11-04' }), '2026-11-05'), true);
    assert.equal(isOverdue(task({ dueDate: '2026-11-05' }), '2026-11-05'), false);
    assert.equal(isOverdue(task({ dueDate: '2026-11-04', status: 'done', progress: 100 }), '2026-11-05'), false);
    assert.equal(isOverdue(task({ dueDate: null }), '2026-11-05'), false);
  });
  it('suma el cronómetro en curso solo a la persona y tarea correctas', () => {
    const live = withLiveTimer([t], { taskId: t.id, userId: 'ru' }, 90);
    assert.equal(live[0]?.assignees.find((a) => a.userId === 'ru')?.realSeconds, 90);
    assert.equal(live[0]?.assignees.find((a) => a.userId === 'ye')?.realSeconds, 4 * 3600);
    assert.equal(withLiveTimer([t], null, 50)[0], t);
    assert.equal(withLiveTimer([t], { taskId: 'otra', userId: 'ru' }, 50)[0], t);
  });
});

describe('tiempo acumulado entre sprints', () => {
  it('suma el tiempo de sprints anteriores, total o por persona', () => {
    const t = { ...task({ a: [['ye', 6, 2], ['ru', 2, 1]] }), priorSeconds: 8 * 3600 };
    t.assignees = t.assignees.map((a) => (a.userId === 'ye' ? { ...a, priorSeconds: 8 * 3600 } : a));
    assert.equal(totalSeconds(t), (8 + 2 + 1) * 3600);
    assert.equal(totalSeconds(t, 'ye'), 10 * 3600);
    assert.equal(totalSeconds(t, 'ru'), 3600);
    assert.equal(totalSeconds(t, 'otro'), 0);
  });
});

describe('esfuerzo por cliente', () => {
  const names = { c1: 'FUCS', c2: 'Externado' };
  const tasks = [
    task({ clientId: 'c1', a: [['ye', 1, 6], ['ru', 1, 2]] }),
    task({ clientId: 'c2', a: [['ru', 1, 3]] }),
    task({ project: 'Heel', a: [['ye', 1, 1]] }),
    task({ project: ' heel ', a: [['ru', 1, 1]] }),
    task({ a: [['ye', 1, 0.5]] }),
    task({ clientId: 'c1', a: [['ye', 1, 0]] }),
  ];
  it('agrupa por cliente del catálogo, por texto escrito a mano y sin cliente, de mayor a menor', () => {
    const r = effortByClient(tasks, { userId: null, clientNames: names });
    assert.deepEqual(
      r.map((x) => [x.label, x.seconds / 3600]),
      [
        ['FUCS', 8],
        ['Externado', 3],
        ['Heel', 2],
        ['Sin cliente', 0.5],
      ],
    );
    assert.equal(r[0]?.pct, Math.round((8 / 13.5) * 100));
  });
  it('filtra por persona y agrupa los menores en "Otros"', () => {
    assert.deepEqual(
      effortByClient(tasks, { userId: 'ru', clientNames: names }).map((x) => x.label),
      ['Externado', 'FUCS', 'heel'],
    );
    const r = effortByClient(tasks, { userId: null, clientNames: names, max: 2 });
    assert.deepEqual(
      r.map((x) => [x.label, x.seconds / 3600]),
      [
        ['FUCS', 8],
        ['Otros (3)', 5.5],
      ],
    );
    assert.deepEqual(effortByClient([], { userId: null, clientNames: names }), []);
    assert.equal(effortByClient([task({ clientId: 'zz', project: '', a: [['ye', 1, 1]] })], { userId: null, clientNames: names })[0]?.label, 'Cliente archivado');
  });
});

describe('filtros, orden e indicadores', () => {
  const team = [user('ye', 'Yerson'), user('ru', 'Rubén')];
  const tasks = [
    task({ name: 'Integración SSO', project: 'One Link', type: 'extra', status: 'review', progress: 90, dueDate: '2026-11-05', requestedBy: 'Cliente', a: [['ru', 6, 8]] }),
    task({ name: 'Guion M3', project: 'FUCS', status: 'doing', progress: 70, dueDate: '2026-11-04', a: [['ye', 10, 16]] }),
    task({ name: 'Plugin', project: 'Externado', status: 'blocked', progress: 30, dueDate: '2026-10-30', a: [['ru', 3, 2]] }),
    task({ name: 'SCORM', project: 'FUCS', status: 'done', progress: 100, dueDate: '2026-11-03', a: [['ru', 4, 4], ['ye', 2, 2.5]] }),
  ];

  it('filtra por persona y por texto (nombre, proyecto o solicitante)', () => {
    assert.equal(filterTasks(tasks, { userId: 'ye', query: '' }).length, 2);
    assert.deepEqual(
      filterTasks(tasks, { userId: null, query: '  fucs ' }).map((t) => t.name),
      ['Guion M3', 'SCORM'],
    );
    assert.equal(filterTasks(tasks, { userId: null, query: 'cliente' }).length, 1);
    assert.equal(filterTasks(tasks, { userId: 'ye', query: 'sso' }).length, 0);
  });

  it('ordena la lista por estado y luego por fecha', () => {
    assert.deepEqual(
      sortForList(tasks).map((t) => t.status),
      ['blocked', 'doing', 'review', 'done'],
    );
    assert.deepEqual(
      sortByDue([task({ dueDate: null }), task({ dueDate: '2026-11-02' })]).map((t) => t.dueDate),
      [null, '2026-11-02'],
    );
  });

  it('calcula los indicadores de la semana', () => {
    const s = computeWeekStats(tasks, tasks, { userId: null, today: '2026-11-05', team, capacityHours: 20 });
    assert.equal(s.totalPlan, 3);
    assert.equal(s.finishedPlan, 1);
    assert.equal(s.completedEstimateMinutes, (4 + 2) * 60, 'estimado de las tareas completadas (SCORM)');
    assert.equal(s.extraCount, 1);
    assert.equal(s.extraRealSeconds, 8 * 3600);
    assert.equal(s.planRealSeconds, (16 + 2 + 4 + 2.5) * 3600);
    assert.equal(s.planEstimateMinutes, (10 + 3 + 4 + 2) * 60);
    assert.equal(s.overdue, 2);
    assert.equal(s.exceeded, 0);
    assert.equal(s.teamSize, 2);
    assert.equal(s.extraSharePct, Math.round((8 / (8 + 24.5)) * 100));
    assert.equal(s.sprintProgress, Math.round((70 + 30 + 100) / 3));
  });

  it('filtra indicadores por persona sin cambiar la carga del equipo', () => {
    const vis = filterTasks(tasks, { userId: 'ye', query: '' });
    const s = computeWeekStats(vis, tasks, { userId: 'ye', today: '2026-11-05', team, capacityHours: 18 });
    assert.equal(s.planRealSeconds, (16 + 2.5) * 3600);
    assert.equal(s.exceeded, 1, 'Yerson suma 18.5 h > 18 h');
    assert.equal(computeWeekStats([], [], { userId: null, today: '2026-11-05', team: [], capacityHours: 40 }).extraSharePct, 0);
  });

  it('calcula la carga por persona y su estado frente a la capacidad', () => {
    const load = computeTeamLoad(tasks, team, 18);
    const ye = load.find((l) => l.user.id === 'ye');
    const ru = load.find((l) => l.user.id === 'ru');
    assert.equal(ye?.taskCount, 2);
    assert.equal(ye?.planSeconds, 18.5 * 3600);
    assert.equal(ye?.state, 'exceeded');
    assert.equal(ye?.deltaMinutes, 30);
    assert.equal(ru?.extraSeconds, 8 * 3600);
    assert.equal(ru?.realSeconds, 14 * 3600);
    assert.equal(ru?.estimateMinutes, 13 * 60);
    assert.equal(ru?.state, 'available');
    assert.equal(ru?.deltaMinutes, 4 * 60);
  });

  it('en tareas completadas la carga toma el mayor entre estimado y registrado', () => {
    // Completada sin registrar: se asume el estimado.
    assert.equal(loadSecondsFor({ status: 'done' }, { estimateMinutes: 240, realSeconds: 0 }), 4 * 3600);
    // Completada con menos tiempo registrado: el estimado.
    assert.equal(loadSecondsFor({ status: 'done' }, { estimateMinutes: 240, realSeconds: 3600 }), 4 * 3600);
    // Completada pasándose del estimado: lo registrado.
    assert.equal(loadSecondsFor({ status: 'done' }, { estimateMinutes: 240, realSeconds: 5 * 3600 }), 5 * 3600);
    // En curso o Cerrada (no se ejecutó): solo lo registrado.
    assert.equal(loadSecondsFor({ status: 'doing' }, { estimateMinutes: 240, realSeconds: 3600 }), 3600);
    assert.equal(loadSecondsFor({ status: 'closed' }, { estimateMinutes: 240, realSeconds: 0 }), 0);

    const load = computeTeamLoad(
      [
        task({ type: 'plan', status: 'done', progress: 100, a: [['ye', 6, 1]] }),
        task({ type: 'extra', status: 'done', progress: 100, a: [['ye', 2, 3]] }),
        task({ type: 'plan', status: 'doing', progress: 50, a: [['ye', 8, 2]] }),
        task({ type: 'plan', status: 'closed', progress: 30, a: [['ye', 5, 0]] }),
      ],
      team,
      10,
    );
    const ye = load.find((l) => l.user.id === 'ye');
    assert.equal(ye?.planSeconds, (6 + 2) * 3600, 'planeadas: 6 h asumidas + 2 h registradas');
    assert.equal(ye?.extraSeconds, 3 * 3600, 'adicional pasada del estimado: lo registrado');
    assert.equal(ye?.realSeconds, 11 * 3600);
    assert.equal(ye?.registeredSeconds, 6 * 3600);
    assert.equal(ye?.assumedSeconds, 5 * 3600);
    assert.equal(ye?.state, 'exceeded', 'la carga asumida cuenta para la capacidad');
    assert.equal(ye?.deltaMinutes, 60);
  });

  it('marca "al límite" desde el 90 % de la capacidad', () => {
    assert.equal(loadState(36 * 3600, 40).state, 'limit');
    assert.equal(loadState(35.9 * 3600, 40).state, 'available');
    assert.equal(loadState(40 * 3600, 40).state, 'limit');
    assert.equal(loadState(40 * 3600 + 1, 40).state, 'exceeded');
  });
});

describe('metadatos y usuarios', () => {
  it('obtiene iniciales y primer nombre', () => {
    assert.equal(initialsOf('Yerson'), 'YE');
    assert.equal(initialsOf('  Ana  María Pérez'), 'AM');
    assert.equal(initialsOf(''), '');
    assert.equal(firstNameOf('Rubén Díaz'), 'Rubén');
  });
  it('expone estados y prioridades del prototipo', () => {
    assert.equal(statusMeta('blocked').l, 'Bloqueada');
    assert.equal(priorityMeta('alta').c, '#D4134F');
    assert.throws(() => statusMeta('x' as never));
    assert.throws(() => priorityMeta('x' as never));
  });
});
