import { randomUUID } from 'node:crypto';
import type { ClientDTO } from '../../shared/types.ts';
import { conflict, forbidden, notFound } from '../http/errors.ts';
import { type Actor, isAdmin, type ServiceContext } from './context.ts';

/** Catálogo de clientes: cualquier persona del equipo puede agregarlos; quien lo creó o Coordinación lo edita o archiva. */
export class ClientsService {
  readonly #ctx: ServiceContext;
  constructor(ctx: ServiceContext) {
    this.#ctx = ctx;
  }

  list(): Promise<ClientDTO[]> {
    return this.#ctx.clients.list();
  }

  async #assertUniqueName(name: string, exceptId: string | null): Promise<void> {
    const same = await this.#ctx.clients.findByName(name);
    if (same && same.id !== exceptId) {
      throw conflict(same.active ? `Ya existe el cliente “${same.name}”.` : `Ya existe el cliente “${same.name}” (archivado). Puedes restaurarlo desde la lista de clientes.`);
    }
  }

  async create(name: string, actor: Actor): Promise<ClientDTO> {
    const ctx = this.#ctx;
    const id = randomUUID();
    await ctx.db.transaction(async () => {
      await this.#assertUniqueName(name, null);
      await ctx.clients.insert({ id, name, createdBy: actor.user.id }, ctx.nowIso());
      await ctx.record({ userId: actor.user.id, action: 'client.create', entity: 'client', entityId: id, details: { name }, ip: actor.ip });
    });
    const c = await ctx.clients.findById(id);
    if (!c) throw new Error('No se pudo crear el cliente.');
    return c;
  }

  async update(id: string, input: { name?: string; active?: boolean }, actor: Actor): Promise<ClientDTO> {
    const ctx = this.#ctx;
    const before = await ctx.clients.findById(id);
    if (!before) throw notFound('El cliente no existe.');
    if (!isAdmin(actor) && before.createdBy !== actor.user.id) throw forbidden('Solo quien creó el cliente o Coordinación pueden editarlo.');
    await ctx.db.transaction(async () => {
      if (input.name !== undefined) await this.#assertUniqueName(input.name, id);
      await ctx.clients.update(id, input, ctx.nowIso());
      await ctx.record({ userId: actor.user.id, action: 'client.update', entity: 'client', entityId: id, details: { ...input, from: before.name }, ip: actor.ip });
    });
    const c = await ctx.clients.findById(id);
    if (!c) throw new Error('No se pudo actualizar el cliente.');
    return c;
  }
}
