import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../utils';

const { organizationService } = vi.hoisted(() => ({
  organizationService: {
    getAll: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    getStats: vi.fn(),
  },
}));

vi.mock('../../services/organizationService', () => ({ organizationService }));

import OrganizationList from '../../pages/OrganizationList';
import OrganizationForm from '../../pages/OrganizationForm';

const orion = {
  id: 'o1',
  name: 'Orion',
  industry: 'Tech',
  website: 'https://orion.test',
  description: 'Solutions technologiques',
  contacts: [{ id: 'c1' }, { id: 'c2' }],
  createdAt: '',
  updatedAt: '',
};
const minimal = { id: 'o2', name: 'Nova', createdAt: '', updatedAt: '' };

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Liste des organisations', () => {
  it('affiche un message pendant le chargement', () => {
    organizationService.getAll.mockReturnValue(new Promise(() => {}));
    renderWithProviders(<OrganizationList />);

    expect(screen.getByText('Loading organizations...')).toBeInTheDocument();
  });

  it('affiche chaque organisation avec ses informations et son nombre de contacts', async () => {
    organizationService.getAll.mockResolvedValue([orion, minimal]);
    renderWithProviders(<OrganizationList />);

    expect(await screen.findByText('Orion')).toBeInTheDocument();
    expect(screen.getByText('Tech')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'https://orion.test' })).toHaveAttribute('target', '_blank');
    expect(screen.getByText('Solutions technologiques')).toBeInTheDocument();
    expect(screen.getByText('Nova')).toBeInTheDocument();
    const counts = screen.getAllByText('Contacts:').map((el) => el.parentElement?.textContent);
    expect(counts).toEqual(['Contacts: 2', 'Contacts: 0']);
  });

  it('invite à créer une première organisation quand la liste est vide', async () => {
    organizationService.getAll.mockResolvedValue([]);
    renderWithProviders(<OrganizationList />);

    expect(await screen.findByText(/No organizations found/)).toBeInTheDocument();
  });

  it("affiche une erreur si l'API ne répond pas", async () => {
    organizationService.getAll.mockRejectedValue(new Error('Network Error'));
    renderWithProviders(<OrganizationList />);

    expect(await screen.findByText('Error loading organizations')).toBeInTheDocument();
  });

  it('supprime une organisation après confirmation', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    organizationService.getAll.mockResolvedValue([orion]);
    organizationService.delete.mockResolvedValue(undefined);
    renderWithProviders(<OrganizationList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    expect(organizationService.delete).toHaveBeenCalledWith('o1');
    await waitFor(() => expect(organizationService.getAll).toHaveBeenCalledTimes(2));
  });

  it("ne supprime rien si l'utilisateur annule", async () => {
    vi.stubGlobal('confirm', vi.fn(() => false));
    organizationService.getAll.mockResolvedValue([orion]);
    renderWithProviders(<OrganizationList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    expect(organizationService.delete).not.toHaveBeenCalled();
  });

  it('signale un échec de suppression', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    const alertMock = vi.fn();
    vi.stubGlobal('alert', alertMock);
    organizationService.getAll.mockResolvedValue([orion]);
    organizationService.delete.mockRejectedValue(new Error('500'));
    renderWithProviders(<OrganizationList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(alertMock).toHaveBeenCalledWith('Failed to delete organization'));
  });
});

describe("Formulaire d'organisation", () => {
  it('crée une organisation, sans envoyer les champs facultatifs vides, puis revient à la liste', async () => {
    organizationService.create.mockResolvedValue(orion);
    renderWithProviders(<OrganizationForm />, { route: '/organizations/new', path: '/organizations/new' });

    expect(screen.getByRole('heading', { name: 'Add Organization' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Name/), 'Orion');
    await userEvent.type(screen.getByLabelText('Website'), 'https://orion.test');
    await userEvent.click(screen.getByRole('button', { name: 'Create Organization' }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/organizations$/));
    expect(organizationService.create).toHaveBeenCalledWith({
      name: 'Orion',
      industry: undefined,
      website: 'https://orion.test',
      description: undefined,
    });
  });

  it('préremplit le formulaire en modification et enregistre les changements', async () => {
    organizationService.getById.mockResolvedValue(orion);
    organizationService.update.mockResolvedValue({ ...orion, industry: 'Santé' });
    renderWithProviders(<OrganizationForm />, { route: '/organizations/o1/edit', path: '/organizations/:id/edit' });

    expect(screen.getByText('Loading organization...')).toBeInTheDocument();
    const industry = await screen.findByLabelText('Industry');
    expect(screen.getByLabelText('Description')).toHaveValue('Solutions technologiques');

    await userEvent.clear(industry);
    await userEvent.type(industry, 'Santé');
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() =>
      expect(organizationService.update).toHaveBeenCalledWith('o1', expect.objectContaining({ industry: 'Santé' })),
    );
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/organizations$/));
  });

  it("affiche une erreur et reste sur le formulaire si l'enregistrement échoue", async () => {
    organizationService.create.mockRejectedValue(new Error('400'));
    renderWithProviders(<OrganizationForm />, { route: '/organizations/new', path: '/organizations/new' });

    await userEvent.type(screen.getByLabelText(/Name/), 'Orion');
    await userEvent.click(screen.getByRole('button', { name: 'Create Organization' }));

    expect(await screen.findByText('Failed to save organization. Please try again.')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/organizations/new');
  });

  it('revient à la liste avec le bouton Cancel', async () => {
    renderWithProviders(<OrganizationForm />, { route: '/organizations/new', path: '/organizations/new' });

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByTestId('location')).toHaveTextContent(/^\/organizations$/);
  });
});
