import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseRich } from '../../src/client/lib/rich.ts';
import { sprintLabel, sprintShort } from '../../src/client/lib/sprints.ts';

describe('sprintLabel', () => {
  const ids = ['2026-W44', '2026-W45'];
  const names = { '2026-W44': 'Sprint 0', '2026-W45': 'Lanzamiento' };

  it('usa el nombre guardado del sprint', () => {
    assert.equal(sprintLabel('2026-W44', names, ids), 'Sprint 0');
    assert.equal(sprintLabel('2026-W45', names, ids), 'Lanzamiento');
  });

  it('anticipa el número del siguiente sprint para semanas posteriores', () => {
    assert.equal(sprintLabel('2026-W46', names, ids), 'Sprint 2');
    assert.equal(sprintLabel('2026-W46', {}, []), 'Sprint 0', 'sin tableros, el primero es el 0');
    assert.equal(sprintLabel('2026-W48', names, ids), 'Sprint 4', 'borradores: el número cuenta las semanas intermedias');
    assert.equal(sprintLabel('2027-W01', names, ['2026-W53']), 'Sprint 1', 'cruza el cambio de año (2026 tiene 53 semanas ISO)');
  });

  it('si la semana actual va después del último sprint, las semanas intermedias no se cuentan', () => {
    const two = ['2026-W45', '2026-W46'];
    const n = { '2026-W45': 'Sprint 0', '2026-W46': 'Sprint 1' };
    // Hoy es la semana 48 y no hay sprint de la 47: se crea directamente la 48 como "Sprint 2".
    assert.equal(sprintLabel('2026-W48', n, two, '2026-W48'), 'Sprint 2');
    assert.equal(sprintLabel('2026-W49', n, two, '2026-W48'), 'Sprint 3');
    assert.equal(sprintLabel('2026-W47', n, two, '2026-W48'), 'Semana 47', 'ya no se puede crear');
    assert.equal(sprintShort('2026-W50', two, '2026-W48'), 'SP4');
    assert.equal(sprintShort('2026-W47', two, '2026-W48'), 'S47');
    // Sin sprints todavía: el de la semana actual será el 0.
    assert.equal(sprintLabel('2026-W48', {}, [], '2026-W48'), 'Sprint 0');
    assert.equal(sprintLabel('2026-W50', {}, [], '2026-W48'), 'Sprint 2');
    assert.equal(sprintLabel('2026-W47', {}, [], '2026-W48'), 'Semana 47');
  });

  it('etiqueta corta para el historial de sprints de una tarea', () => {
    assert.equal(sprintShort('2026-W44', ids), 'SP0');
    assert.equal(sprintShort('2026-W45', ids), 'SP1');
    assert.equal(sprintShort('2026-W47', ids), 'SP3');
    assert.equal(sprintShort('2026-W40', ids), 'S40');
  });

  it('una semana intermedia sin tablero se muestra como semana', () => {
    assert.equal(sprintLabel('2026-W40', names, ids), 'Semana 40');
  });
});

describe('texto con negrita', () => {
  it('reconoce **negrita** y saltos de línea, sin interpretar HTML', () => {
    assert.deepEqual(parseRich('Entregar **guion** hoy\n<b>x</b>'), [
      { text: 'Entregar ', bold: false },
      { text: 'guion', bold: true },
      { text: ' hoy', bold: false },
      'br',
      { text: '<b>x</b>', bold: false },
    ]);
    assert.deepEqual(parseRich('**a\nb**'), [{ text: 'a', bold: true }, 'br', { text: 'b', bold: true }]);
    assert.deepEqual(parseRich(''), []);
    assert.deepEqual(parseRich('** sin cierre'), [{ text: '** sin cierre', bold: false }]);
  });
});
