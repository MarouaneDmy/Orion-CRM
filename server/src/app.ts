import express, { Application, NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import organizationRoutes from './routes/organizationRoutes';
import contactRoutes from './routes/contactRoutes';
import { logger } from './logger';
import { requestLogger } from './middlewares/requestLogger';

/**
 * Application Express, sans démarrage du serveur.
 * La séparer de listen() permet de la tester sans ouvrir de port fixe.
 */
const app: Application = express();

// Origines autorisées à appeler l'API depuis un navigateur.
// En conteneurs, Nginx sert le front et l'API sur la même origine, CORS n'intervient pas.
// En développement, le front Vite (port 4200) appelle l'API sur le port 8080.
const allowedOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:4200')
  .split(',')
  .map((origin) => origin.trim());

// Middleware
app.use(requestLogger);
// En-têtes de sécurité HTTP et suppression de l'en-tête X-Powered-By
app.use(helmet());
app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

// Routes
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'OK', message: 'Orion CRM API is running' });
});

app.use('/api/organizations', organizationRoutes);
app.use('/api/contacts', contactRoutes);

// 404 handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'Route not found' });
});

// Error handler (Express ne le reconnaît qu'avec ses quatre paramètres)
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  logger.error('unhandled_error', { event: 'unhandled_error', error: err.message, stack: err.stack });
  res.status(500).json({ error: 'Internal server error' });
});

export default app;
