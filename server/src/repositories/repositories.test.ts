import { beforeEach, describe, expect, it, vi } from 'vitest';

// Faux client Prisma : les repositories sont testés sans base de données
const prisma = vi.hoisted(() => {
  const delegate = () => ({
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    count: vi.fn(),
  });
  return { contact: delegate(), organization: delegate() };
});

vi.mock('@prisma/client', () => ({
  PrismaClient: class {
    contact = prisma.contact;
    organization = prisma.organization;
  },
}));

import { contactRepository } from './contactRepository';
import { organizationRepository } from './organizationRepository';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('contactRepository', () => {
  it("liste les contacts avec leur organisation, du plus récent au plus ancien", async () => {
    prisma.contact.findMany.mockResolvedValue([{ id: 'c1' }]);

    await expect(contactRepository.findAll()).resolves.toEqual([{ id: 'c1' }]);
    expect(prisma.contact.findMany).toHaveBeenCalledWith({
      include: { organization: true },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('cherche un contact par identifiant avec son organisation', async () => {
    prisma.contact.findUnique.mockResolvedValue(null);

    await expect(contactRepository.findById('c1')).resolves.toBeNull();
    expect(prisma.contact.findUnique).toHaveBeenCalledWith({
      where: { id: 'c1' },
      include: { organization: true },
    });
  });

  it('crée, modifie et supprime un contact', async () => {
    const data = { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@orion.test' };

    await contactRepository.create(data);
    await contactRepository.update('c1', { position: 'CTO' });
    await contactRepository.delete('c1');

    expect(prisma.contact.create).toHaveBeenCalledWith({ data });
    expect(prisma.contact.update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { position: 'CTO' } });
    expect(prisma.contact.delete).toHaveBeenCalledWith({ where: { id: 'c1' } });
  });

  it('compte les contacts', async () => {
    prisma.contact.count.mockResolvedValue(7);

    await expect(contactRepository.getStats()).resolves.toEqual({ total: 7 });
  });
});

describe('organizationRepository', () => {
  it('liste les organisations avec leurs contacts, de la plus récente à la plus ancienne', async () => {
    prisma.organization.findMany.mockResolvedValue([]);

    await organizationRepository.findAll();
    expect(prisma.organization.findMany).toHaveBeenCalledWith({
      include: { contacts: true },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('cherche une organisation par identifiant avec ses contacts', async () => {
    await organizationRepository.findById('o1');
    expect(prisma.organization.findUnique).toHaveBeenCalledWith({
      where: { id: 'o1' },
      include: { contacts: true },
    });
  });

  it('crée, modifie et supprime une organisation', async () => {
    await organizationRepository.create({ name: 'Orion' });
    await organizationRepository.update('o1', { industry: 'Tech' });
    await organizationRepository.delete('o1');

    expect(prisma.organization.create).toHaveBeenCalledWith({ data: { name: 'Orion' } });
    expect(prisma.organization.update).toHaveBeenCalledWith({ where: { id: 'o1' }, data: { industry: 'Tech' } });
    expect(prisma.organization.delete).toHaveBeenCalledWith({ where: { id: 'o1' } });
  });

  it('compte les organisations', async () => {
    prisma.organization.count.mockResolvedValue(3);

    await expect(organizationRepository.getStats()).resolves.toEqual({ total: 3 });
  });
});
