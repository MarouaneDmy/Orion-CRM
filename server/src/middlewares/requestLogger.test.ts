import { describe, expect, it } from 'vitest';
import { levelForStatus } from './requestLogger';

describe('levelForStatus', () => {
  it('renvoie info pour les réponses réussies et les redirections', () => {
    expect(levelForStatus(200)).toBe('info');
    expect(levelForStatus(201)).toBe('info');
    expect(levelForStatus(304)).toBe('info');
  });

  it('renvoie warn pour les erreurs client', () => {
    expect(levelForStatus(400)).toBe('warn');
    expect(levelForStatus(404)).toBe('warn');
  });

  it('renvoie error pour les erreurs serveur', () => {
    expect(levelForStatus(500)).toBe('error');
    expect(levelForStatus(503)).toBe('error');
  });
});
