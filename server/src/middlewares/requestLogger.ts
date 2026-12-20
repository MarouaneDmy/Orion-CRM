import { NextFunction, Request, Response } from 'express';
import { logger } from '../logger';

type LogLevel = 'error' | 'warn' | 'info' | 'debug';

/** Niveau de log selon le code HTTP de la réponse. */
export function levelForStatus(status: number): LogLevel {
  if (status >= 500) return 'error';
  if (status >= 400) return 'warn';
  return 'info';
}

/**
 * Journalise chaque requête HTTP une fois la réponse envoyée,
 * avec sa méthode, sa route, son code de retour et sa durée.
 * Le healthcheck Docker (toutes les 10 secondes) est journalisé en debug
 * pour ne pas noyer les vrais appels.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    const path = req.originalUrl.split('?')[0];
    const level: LogLevel = path === '/api/health' ? 'debug' : levelForStatus(res.statusCode);

    logger.log(level, 'http_request', {
      event: 'http_request',
      http_method: req.method,
      http_path: path,
      // Route générique (/api/contacts/:id) pour regrouper les appels dans Kibana
      route: req.route ? `${req.baseUrl}${req.route.path}` : 'unmatched',
      http_status: res.statusCode,
      response_time_ms: Math.round(durationMs * 100) / 100,
      user_agent: req.get('user-agent') ?? '',
    });
  });

  next();
}
