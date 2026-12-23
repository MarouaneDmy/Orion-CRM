import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

// Tests de l'API par HTTP : routes, contrôleurs, services et validation sont réels,
// seuls les repositories (accès à la base) sont simulés.
const { repoMock } = vi.hoisted(() => ({
  repoMock: () => ({
    findAll: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    getStats: vi.fn(),
  }),
}));

vi.mock('../repositories/contactRepository', () => ({ contactRepository: repoMock() }));
vi.mock('../repositories/organizationRepository', () => ({ organizationRepository: repoMock() }));

import app from '../app';
import { logger } from '../logger';
import { contactRepository } from '../repositories/contactRepository';
import { organizationRepository } from '../repositories/organizationRepository';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  vi.clearAllMocks();
  // Les logs HTTP ne sont pas utiles dans la sortie des tests
  vi.spyOn(logger, 'log').mockImplementation(() => logger);
});

const send = (method: string, path: string, body?: unknown) =>
  fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

// Les deux ressources suivent exactement le même contrat, testé une seule fois
describe.each([
  {
    resource: 'contacts',
    repo: vi.mocked(contactRepository),
    item: { id: 'c1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@orion.test' },
    valid: { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@orion.test' },
    invalid: { firstName: 'Ada', email: 'pas-un-email' },
    update: { position: 'CTO' },
    notFound: 'Contact not found',
  },
  {
    resource: 'organizations',
    repo: vi.mocked(organizationRepository),
    item: { id: 'o1', name: 'Orion' },
    valid: { name: 'Orion', website: 'https://orion.test' },
    invalid: { name: '' },
    update: { industry: 'Tech' },
    notFound: 'Organization not found',
  },
])('API /api/$resource', ({ resource, repo, item, valid, invalid, update, notFound }) => {
  const url = `/api/${resource}`;

  it('GET liste les éléments', async () => {
    repo.findAll.mockResolvedValue([item] as never);

    const res = await send('GET', url);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([item]);
  });

  it('GET /stats renvoie le total', async () => {
    repo.getStats.mockResolvedValue({ total: 4 });

    const res = await send('GET', `${url}/stats`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ total: 4 });
    expect(repo.findById).not.toHaveBeenCalled();
  });

  it('GET /:id renvoie un élément existant', async () => {
    repo.findById.mockResolvedValue(item as never);

    const res = await send('GET', `${url}/${item.id}`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(item);
  });

  it('GET /:id répond 404 pour un élément inexistant', async () => {
    repo.findById.mockResolvedValue(null);

    const res = await send('GET', `${url}/inconnu`);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: notFound });
  });

  it('POST crée un élément valide et répond 201', async () => {
    repo.create.mockResolvedValue(item as never);

    const res = await send('POST', url, valid);

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual(item);
    expect(repo.create).toHaveBeenCalledWith(valid);
  });

  it("POST refuse des données invalides avec 400 sans toucher à la base", async () => {
    const res = await send('POST', url, invalid);

    expect(res.status).toBe(400);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('PUT /:id modifie un élément existant', async () => {
    repo.findById.mockResolvedValue(item as never);
    repo.update.mockResolvedValue({ ...item, ...update } as never);

    const res = await send('PUT', `${url}/${item.id}`, update);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...item, ...update });
    expect(repo.update).toHaveBeenCalledWith(item.id, update);
  });

  it('PUT /:id répond 404 pour un élément inexistant', async () => {
    repo.findById.mockResolvedValue(null);

    const res = await send('PUT', `${url}/inconnu`, update);

    expect(res.status).toBe(404);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('PUT /:id refuse des données invalides avec 400', async () => {
    const res = await send('PUT', `${url}/${item.id}`, invalid);

    expect(res.status).toBe(400);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('DELETE /:id supprime un élément existant et répond 204', async () => {
    repo.findById.mockResolvedValue(item as never);

    const res = await send('DELETE', `${url}/${item.id}`);

    expect(res.status).toBe(204);
    expect(repo.delete).toHaveBeenCalledWith(item.id);
  });

  it('DELETE /:id répond 404 pour un élément inexistant', async () => {
    repo.findById.mockResolvedValue(null);

    const res = await send('DELETE', `${url}/inconnu`);

    expect(res.status).toBe(404);
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('répond 500 sans détail technique quand la base est indisponible', async () => {
    const panne = new Error('SQLITE_BUSY: database is locked');
    repo.findAll.mockRejectedValue(panne);
    repo.findById.mockRejectedValue(panne);
    repo.getStats.mockRejectedValue(panne);

    for (const path of [url, `${url}/${item.id}`, `${url}/stats`]) {
      const res = await send('GET', path);
      expect(res.status).toBe(500);
      expect(JSON.stringify(await res.json())).not.toContain('SQLITE');
    }

    const res = await send('DELETE', `${url}/${item.id}`);
    expect(res.status).toBe(500);
  });
});
