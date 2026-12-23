import { beforeEach, describe, expect, it, vi } from 'vitest';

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

import { contactRepository } from '../repositories/contactRepository';
import { organizationRepository } from '../repositories/organizationRepository';
import { contactService } from './contactService';
import { organizationService } from './organizationService';

const contactRepo = vi.mocked(contactRepository);
const orgRepo = vi.mocked(organizationRepository);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('contactService', () => {
  const contact = { id: 'c1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@orion.test' };

  it('renvoie la liste et les statistiques du repository', async () => {
    contactRepo.findAll.mockResolvedValue([contact] as never);
    contactRepo.getStats.mockResolvedValue({ total: 1 });

    await expect(contactService.getAllContacts()).resolves.toEqual([contact]);
    await expect(contactService.getContactStats()).resolves.toEqual({ total: 1 });
  });

  it('renvoie un contact existant', async () => {
    contactRepo.findById.mockResolvedValue(contact as never);

    await expect(contactService.getContactById('c1')).resolves.toEqual(contact);
  });

  it("lève une erreur si le contact n'existe pas", async () => {
    contactRepo.findById.mockResolvedValue(null);

    await expect(contactService.getContactById('inconnu')).rejects.toThrow('Contact not found');
  });

  it('crée un contact', async () => {
    contactRepo.create.mockResolvedValue(contact as never);

    await expect(contactService.createContact(contact)).resolves.toEqual(contact);
    expect(contactRepo.create).toHaveBeenCalledWith(contact);
  });

  it("vérifie l'existence du contact avant de le modifier ou de le supprimer", async () => {
    contactRepo.findById.mockResolvedValue(contact as never);

    await contactService.updateContact('c1', { position: 'CTO' });
    await contactService.deleteContact('c1');

    expect(contactRepo.update).toHaveBeenCalledWith('c1', { position: 'CTO' });
    expect(contactRepo.delete).toHaveBeenCalledWith('c1');
  });

  it("ne modifie ni ne supprime rien si le contact n'existe pas", async () => {
    contactRepo.findById.mockResolvedValue(null);

    await expect(contactService.updateContact('inconnu', {})).rejects.toThrow('Contact not found');
    await expect(contactService.deleteContact('inconnu')).rejects.toThrow('Contact not found');
    expect(contactRepo.update).not.toHaveBeenCalled();
    expect(contactRepo.delete).not.toHaveBeenCalled();
  });
});

describe('organizationService', () => {
  const organization = { id: 'o1', name: 'Orion' };

  it('renvoie la liste et les statistiques du repository', async () => {
    orgRepo.findAll.mockResolvedValue([organization] as never);
    orgRepo.getStats.mockResolvedValue({ total: 1 });

    await expect(organizationService.getAllOrganizations()).resolves.toEqual([organization]);
    await expect(organizationService.getOrganizationStats()).resolves.toEqual({ total: 1 });
  });

  it("lève une erreur si l'organisation n'existe pas", async () => {
    orgRepo.findById.mockResolvedValue(null);

    await expect(organizationService.getOrganizationById('inconnu')).rejects.toThrow('Organization not found');
  });

  it("crée, modifie et supprime une organisation existante", async () => {
    orgRepo.findById.mockResolvedValue(organization as never);
    orgRepo.create.mockResolvedValue(organization as never);

    await organizationService.createOrganization({ name: 'Orion' });
    await organizationService.updateOrganization('o1', { industry: 'Tech' });
    await organizationService.deleteOrganization('o1');

    expect(orgRepo.create).toHaveBeenCalledWith({ name: 'Orion' });
    expect(orgRepo.update).toHaveBeenCalledWith('o1', { industry: 'Tech' });
    expect(orgRepo.delete).toHaveBeenCalledWith('o1');
  });

  it("ne modifie ni ne supprime rien si l'organisation n'existe pas", async () => {
    orgRepo.findById.mockResolvedValue(null);

    await expect(organizationService.updateOrganization('inconnu', {})).rejects.toThrow('Organization not found');
    await expect(organizationService.deleteOrganization('inconnu')).rejects.toThrow('Organization not found');
    expect(orgRepo.update).not.toHaveBeenCalled();
    expect(orgRepo.delete).not.toHaveBeenCalled();
  });
});
