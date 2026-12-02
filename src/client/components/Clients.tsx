import { useState } from 'react';
import { LIMITS } from '../../shared/constants.ts';
import type { ClientDTO, TaskDTO } from '../../shared/types.ts';
import type { Planner } from '../hooks/usePlanner.ts';
import { C, inputStyle, LEXEND, Modal, primaryBtn, secondaryBtn } from './ui.tsx';

const norm = (s: string): string =>
  s
    .trim()
    .toLocaleLowerCase('es')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** Cliente activo con el mismo nombre (sin distinguir mayúsculas ni tildes). */
export function findClientByName(clients: readonly ClientDTO[], name: string): ClientDTO | undefined {
  const n = norm(name);
  return n ? clients.find((c) => norm(c.name) === n) : undefined;
}

// ================================================================ panel de clientes

/** Lugar para que cualquier persona del equipo agregue clientes; quien lo creó o Coordinación lo edita o archiva. */
export function ClientsPanel({ p, onClose }: { p: Planner; onClose: () => void }) {
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const duplicate = findClientByName(p.clients, name);
  const q = norm(query);
  const list = p.clients.filter((c) => (showArchived || c.active) && (!q || norm(c.name).includes(q)));
  const archived = p.clients.filter((c) => !c.active).length;
  const canEdit = (c: ClientDTO): boolean => p.isAdmin || c.createdBy === p.me.id;

  const add = async (): Promise<void> => {
    const clean = name.trim();
    if (!clean || duplicate || saving) return;
    setSaving(true);
    const c = await p.createClient(clean);
    setSaving(false);
    if (c) setName('');
  };
  const saveEdit = async (): Promise<void> => {
    if (!editing) return;
    const clean = editing.name.trim();
    const before = p.clients.find((c) => c.id === editing.id);
    if (!clean || clean === before?.name) {
      setEditing(null);
      return;
    }
    if (await p.updateClient(editing.id, { name: clean })) setEditing(null);
  };

  return (
    <Modal onClose={onClose} labelledBy="clients-title" maxWidth={560} closeOnEsc>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <h2 id="clients-title" style={{ fontFamily: LEXEND, fontWeight: 600, fontSize: 20, margin: 0, flex: 1 }}>
          Clientes
        </h2>
        <button onClick={onClose} aria-label="Cerrar" style={{ width: 36, height: 36, borderRadius: 10, border: 0, background: C.soft, fontSize: 18, cursor: 'pointer', color: C.ink2 }}>
          ×
        </button>
      </div>
      <p style={{ color: C.ink2, fontSize: 13, lineHeight: 1.5, margin: '6px 0 16px' }}>
        Cualquier persona del equipo puede agregar clientes. Al crear una tarea, elígelos en el campo <b>Cliente</b>: así el tiempo de todos queda agrupado igual en la gráfica de <b>Carga del equipo</b>.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
        style={{ display: 'flex', gap: 8 }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={LIMITS.clientName}
          placeholder="Nombre del cliente nuevo"
          aria-label="Nombre del cliente nuevo"
          aria-describedby={duplicate ? 'client-dup' : undefined}
          style={{ ...inputStyle, flex: 1, fontSize: 14 }}
        />
        <button type="submit" className="hv-primary" disabled={!name.trim() || !!duplicate || saving} style={{ ...primaryBtn, padding: '9px 16px', opacity: !name.trim() || duplicate ? 0.55 : 1 }}>
          Agregar
        </button>
      </form>
      {duplicate && (
        <div id="client-dup" role="status" style={{ fontSize: 12, color: C.pinkDark, fontWeight: 700, marginTop: 6 }}>
          Ya existe “{duplicate.name}”{duplicate.active ? '' : ' (archivado)'}.
          {!duplicate.active && canEdit(duplicate) && (
            <button type="button" onClick={() => void p.updateClient(duplicate.id, { active: true }).then((c) => c && setName(''))} style={{ border: 0, background: 'transparent', color: C.purple, fontWeight: 800, cursor: 'pointer', textDecoration: 'underline' }}>
              Restaurarlo
            </button>
          )}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar cliente" aria-label="Buscar cliente" style={{ ...inputStyle, flex: 1, minWidth: 160 }} />
        {archived > 0 && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: C.ink2, cursor: 'pointer' }}>
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            Ver archivados ({archived})
          </label>
        )}
      </div>

      <ul aria-label="Lista de clientes" style={{ listStyle: 'none', padding: 0, margin: '10px 0 0', border: `1px solid ${C.line}`, borderRadius: 12, overflow: 'hidden' }}>
        {list.map((c, i) => {
          const isEditing = editing?.id === c.id;
          const allowed = canEdit(c);
          return (
            <li key={c.id} data-testid="client-row" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderTop: i ? `1px solid ${C.line2}` : undefined, background: c.active ? '#fff' : '#FBFAFC' }}>
              {isEditing ? (
                <input
                  autoFocus
                  value={editing.name}
                  maxLength={LIMITS.clientName}
                  aria-label={`Nuevo nombre de ${c.name}`}
                  onChange={(e) => setEditing({ id: c.id, name: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void saveEdit();
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setEditing(null);
                    }
                  }}
                  onBlur={() => void saveEdit()}
                  style={{ ...inputStyle, flex: 1 }}
                />
              ) : (
                <span style={{ flex: 1, minWidth: 0, fontWeight: 700, color: c.active ? C.ink : C.muted, overflowWrap: 'anywhere' }}>
                  {c.name}
                  {!c.active && <span style={{ fontWeight: 600, fontSize: 12, color: C.muted }}> · archivado</span>}
                </span>
              )}
              {!isEditing && (
                <>
                  <button
                    onClick={() => setEditing({ id: c.id, name: c.name })}
                    disabled={!allowed}
                    title={allowed ? 'Cambiar nombre' : 'Solo quien lo creó o Coordinación pueden editarlo'}
                    aria-label={`Cambiar nombre de ${c.name}`}
                    style={{ ...secondaryBtn, padding: '5px 10px', fontSize: 12, opacity: allowed ? 1 : 0.45 }}
                  >
                    Editar
                  </button>
                  <button
                    onClick={() => void p.updateClient(c.id, { active: !c.active })}
                    disabled={!allowed}
                    title={allowed ? (c.active ? 'Ocultar de la lista al crear tareas (no borra el historial)' : 'Volver a mostrar en la lista') : 'Solo quien lo creó o Coordinación pueden archivarlo'}
                    aria-label={`${c.active ? 'Archivar' : 'Restaurar'} ${c.name}`}
                    style={{ ...secondaryBtn, padding: '5px 10px', fontSize: 12, opacity: allowed ? 1 : 0.45 }}
                  >
                    {c.active ? 'Archivar' : 'Restaurar'}
                  </button>
                </>
              )}
            </li>
          );
        })}
        {!list.length && <li style={{ padding: 14, color: C.muted, fontSize: 13 }}>{p.clients.length ? 'Ningún cliente coincide con la búsqueda.' : 'Aún no hay clientes. Agrega el primero arriba.'}</li>}
      </ul>
    </Modal>
  );
}

// ================================================================ selector en la tarea

const MANUAL = '__manual__';
const NEW = '__new__';

/**
 * Campo "Cliente" de la tarea: desplegable con los clientes del equipo (recomendado) y,
 * como alternativa, escribir uno a mano o agregar uno nuevo sin salir de la tarea.
 */
export function ClientPicker({ p, task }: { p: Planner; task: TaskDTO }) {
  const [mode, setMode] = useState<'list' | 'manual' | 'new'>(task.clientId || !task.project ? 'list' : 'manual');
  const [manual, setManual] = useState(task.project);
  const [fresh, setFresh] = useState('');
  const active = p.clients.filter((c) => c.active || c.id === task.clientId);
  const match = mode === 'manual' ? findClientByName(p.clients.filter((c) => c.active), manual) : undefined;
  const freshDup = findClientByName(p.clients, fresh);

  const pick = (value: string): void => {
    if (value === MANUAL) {
      setMode('manual');
      setManual(task.clientId ? '' : task.project);
      return;
    }
    if (value === NEW) {
      setMode('new');
      setFresh('');
      return;
    }
    setMode('list');
    if (value) void p.patchTask(task, { clientId: value, project: '' });
    else void p.patchTask(task, { clientId: null, project: '' });
  };
  const saveManual = (value: string): void => {
    const v = value.trim();
    if (v === task.project && !task.clientId) return;
    void p.patchTask(task, { clientId: null, project: v });
  };
  const addFresh = async (): Promise<void> => {
    if (freshDup) {
      pick(freshDup.id);
      return;
    }
    const c = await p.createClient(fresh);
    if (c) pick(c.id);
  };

  const selectValue = mode === 'manual' ? MANUAL : mode === 'new' ? NEW : (task.clientId ?? '');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <select id="d-client" value={selectValue} onChange={(e) => pick(e.target.value)} style={inputStyle}>
        <option value="">Sin cliente</option>
        {active.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
            {c.active ? '' : ' (archivado)'}
          </option>
        ))}
        <option value={NEW}>+ Agregar cliente nuevo…</option>
        <option value={MANUAL}>✎ Escribir otro (sin guardar en la lista)…</option>
      </select>
      {mode === 'new' && (
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            autoFocus
            value={fresh}
            maxLength={LIMITS.clientName}
            onChange={(e) => setFresh(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && fresh.trim()) {
                e.preventDefault();
                void addFresh();
              }
            }}
            placeholder="Nombre del cliente"
            aria-label="Nombre del cliente nuevo"
            style={{ ...inputStyle, flex: 1 }}
          />
          <button type="button" className="hv-primary" disabled={!fresh.trim()} onClick={() => void addFresh()} style={{ ...primaryBtn, padding: '6px 12px', fontSize: 13 }}>
            {freshDup ? 'Usar' : 'Agregar'}
          </button>
          <button type="button" onClick={() => setMode('list')} style={{ ...secondaryBtn, padding: '6px 10px', fontSize: 13 }}>
            Cancelar
          </button>
        </div>
      )}
      {mode === 'new' && freshDup && <div style={{ fontSize: 12, color: C.muted }}>Ya existe “{freshDup.name}”: se usará ese.</div>}
      {mode === 'manual' && (
        <>
          <input
            autoFocus={!task.project}
            value={manual}
            maxLength={LIMITS.project}
            onChange={(e) => setManual(e.target.value)}
            onBlur={() => saveManual(manual)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveManual(manual);
            }}
            placeholder="Cliente escrito a mano"
            aria-label="Cliente escrito a mano"
            style={inputStyle}
          />
          {match ? (
            <button type="button" onClick={() => pick(match.id)} style={{ alignSelf: 'flex-start', border: 0, background: 'transparent', color: C.purple, fontWeight: 800, fontSize: 12, cursor: 'pointer', padding: 0, textDecoration: 'underline' }}>
              Usar “{match.name}” de la lista
            </button>
          ) : (
            <div style={{ fontSize: 12, color: C.muted }}>Sugerencia: elige un cliente de la lista para que el tiempo se agrupe igual en los informes.</div>
          )}
        </>
      )}
    </div>
  );
}
