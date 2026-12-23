import { describe, expect, it } from 'vitest';
import { CreateContactSchema, UpdateContactSchema } from './contactModel';
import { CreateOrganizationSchema, UpdateOrganizationSchema } from './organizationModel';

describe('Schéma de validation des contacts', () => {
  const valid = { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@orion.test' };

  it('accepte un contact avec les champs obligatoires', () => {
    expect(CreateContactSchema.safeParse(valid).success).toBe(true);
  });

  it('accepte les champs facultatifs', () => {
    const result = CreateContactSchema.safeParse({
      ...valid,
      phone: '0102030405',
      position: 'CTO',
      organizationId: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
    });
    expect(result.success).toBe(true);
  });

  it.each([
    ['un prénom vide', { ...valid, firstName: '' }],
    ['un nom absent', { firstName: 'Ada', email: 'ada@orion.test' }],
    ['un email invalide', { ...valid, email: 'pas-un-email' }],
    ["un identifiant d'organisation qui n'est pas un UUID", { ...valid, organizationId: '42' }],
  ])('refuse %s', (_cas, data) => {
    expect(CreateContactSchema.safeParse(data).success).toBe(false);
  });

  it('accepte une mise à jour partielle mais garde les règles de format', () => {
    expect(UpdateContactSchema.safeParse({ position: 'CEO' }).success).toBe(true);
    expect(UpdateContactSchema.safeParse({ email: 'invalide' }).success).toBe(false);
  });
});

describe('Schéma de validation des organisations', () => {
  it('accepte une organisation avec seulement un nom', () => {
    expect(CreateOrganizationSchema.safeParse({ name: 'Orion' }).success).toBe(true);
  });

  it('accepte un site web valide ou vide', () => {
    expect(CreateOrganizationSchema.safeParse({ name: 'Orion', website: 'https://orion.test' }).success).toBe(true);
    expect(CreateOrganizationSchema.safeParse({ name: 'Orion', website: '' }).success).toBe(true);
  });

  it.each([
    ['un nom vide', { name: '' }],
    ['un nom absent', { industry: 'Tech' }],
    ['un site web invalide', { name: 'Orion', website: 'orion' }],
  ])('refuse %s', (_cas, data) => {
    expect(CreateOrganizationSchema.safeParse(data).success).toBe(false);
  });

  it('accepte une mise à jour partielle', () => {
    expect(UpdateOrganizationSchema.safeParse({ industry: 'Santé' }).success).toBe(true);
  });
});
