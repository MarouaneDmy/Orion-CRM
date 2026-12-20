import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import app from './app';
import { logger } from './logger';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  // Port 0 : le système choisit un port libre
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('API Orion CRM', () => {
  it('GET /api/health répond 200 avec le statut OK', async () => {
    const res = await fetch(`${baseUrl}/api/health`);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'OK' });
  });

  it('ne divulgue pas la technologie du serveur et ajoute les en-têtes de sécurité', async () => {
    const res = await fetch(`${baseUrl}/api/health`);

    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it("autorise l'origine du front-end et refuse les autres", async () => {
    const allowed = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'http://localhost:4200' } });
    const refused = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'https://site-malveillant.example' } });

    expect(allowed.headers.get('access-control-allow-origin')).toBe('http://localhost:4200');
    expect(refused.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('journalise le healthcheck en debug', async () => {
    const logSpy = vi.spyOn(logger, 'log');

    await fetch(`${baseUrl}/api/health`);

    await vi.waitFor(() =>
      expect(logSpy).toHaveBeenCalledWith(
        'debug',
        'http_request',
        expect.objectContaining({ http_path: '/api/health', route: '/api/health', http_status: 200 }),
      ),
    );
  });

  it('répond 404 sur une route inconnue et journalise un avertissement', async () => {
    const logSpy = vi.spyOn(logger, 'log');

    const res = await fetch(`${baseUrl}/api/inconnue?page=2`);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Route not found' });
    await vi.waitFor(() =>
      expect(logSpy).toHaveBeenCalledWith(
        'warn',
        'http_request',
        expect.objectContaining({
          http_method: 'GET',
          http_path: '/api/inconnue',
          route: 'unmatched',
          http_status: 404,
        }),
      ),
    );
  });

  it('mesure une durée de réponse positive', async () => {
    const logSpy = vi.spyOn(logger, 'log');

    await fetch(`${baseUrl}/api/inconnue`);

    await vi.waitFor(() => expect(logSpy).toHaveBeenCalled());
    const args = logSpy.mock.calls[0] as unknown[];
    const meta = args[2] as { response_time_ms: number };
    expect(meta.response_time_ms).toBeGreaterThanOrEqual(0);
  });
});
