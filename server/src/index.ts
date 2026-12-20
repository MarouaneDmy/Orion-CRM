// Chargé en premier pour que les variables du .env soient disponibles partout
import 'dotenv/config';
import app from './app';
import { logger } from './logger';

const PORT = Number(process.env.PORT) || 8080;

app.listen(PORT, () => {
  logger.info('server_started', {
    event: 'server_started',
    port: PORT,
    health_check: `http://localhost:${PORT}/api/health`,
  });
});
