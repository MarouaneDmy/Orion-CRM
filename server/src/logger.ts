import winston from 'winston';

/**
 * Logger applicatif.
 * Chaque ligne est un objet JSON (horodatage, niveau, service, message et champs
 * métier), écrit sur la sortie standard. Docker la récupère, puis Logstash la
 * transmet à Elasticsearch sans avoir à la découper.
 */
export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  defaultMeta: { service: 'orion-crm-backend' },
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json(),
  ),
  transports: [new winston.transports.Console()],
  // Pas de bruit dans la sortie des tests
  silent: process.env.NODE_ENV === 'test',
});
