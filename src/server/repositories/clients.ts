import type { ClientDTO } from '../../shared/types.ts';
import { isUuid } from '../../shared/validation.ts';
import type { Database } from '../db/database.ts';

interface ClientRow {
  id: string;
  name: string;
  active: boolean | number;
  created_by: string | null;
  created_at: string;
}

const toClient = (r: ClientRow): ClientDTO => ({ id: r.id, name: r.name, active: Boolean(r.active), createdBy: r.created_by, createdAt: r.created_at });
const CLIENT_COLS = 'id, name, active, created_by, created_at';

export class ClientsRepository {
  readonly #db: Database;
  constructor(db: Database) {
    this.#db = db;
  }

  /** Todos (activos e archivados), en orden alfabético sin distinguir mayúsculas. */
  async list(): Promise<ClientDTO[]> {
    return (await this.#db.all<ClientRow>(`SELECT ${CLIENT_COLS} FROM clients ORDER BY lower(name), id`)).map(toClient);
  }

  async findById(id: string): Promise<ClientDTO | undefined> {
    if (!isUuid(id)) return undefined;
    const r = await this.#db.get<ClientRow>(`SELECT ${CLIENT_COLS} FROM clients WHERE id = $id`, { id });
    return r ? toClient(r) : undefined;
  }

  /** Busca por nombre sin distinguir mayúsculas ni espacios de los extremos. */
  async findByName(name: string): Promise<ClientDTO | undefined> {
    const r = await this.#db.get<ClientRow>(`SELECT ${CLIENT_COLS} FROM clients WHERE lower(trim(name)) = lower(trim($name))`, { name });
    return r ? toClient(r) : undefined;
  }

  async insert(c: { id: string; name: string; createdBy: string }, now: string): Promise<void> {
    await this.#db.run('INSERT INTO clients (id, name, active, created_by, created_at, updated_at) VALUES ($id, $name, $active, $createdBy, $now, $now)', {
      ...c,
      active: true,
      now,
    });
  }

  async update(id: string, c: { name?: string; active?: boolean }, now: string): Promise<void> {
    const sets: string[] = ['updated_at = $now'];
    const params: Record<string, string | boolean> = { id, now };
    if (c.name !== undefined) {
      sets.push('name = $name');
      params.name = c.name;
    }
    if (c.active !== undefined) {
      sets.push('active = $active');
      params.active = c.active;
    }
    await this.#db.run(`UPDATE clients SET ${sets.join(', ')} WHERE id = $id`, params);
  }

  async usage(id: string): Promise<number> {
    return Number((await this.#db.get<{ n: number }>('SELECT count(*) AS n FROM tasks WHERE client_id = $id AND deleted_at IS NULL', { id }))?.n ?? 0);
  }
}
