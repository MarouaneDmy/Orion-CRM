import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../utils';

const { contactService, organizationService } = vi.hoisted(() => {
  const service = () => ({
    getAll: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    getStats: vi.fn(),
  });
  return { contactService: service(), organizationService: service() };
});

vi.mock('../../services/contactService', () => ({ contactService }));
vi.mock('../../services/organizationService', () => ({ organizationService }));

import ContactList from '../../pages/ContactList';
import ContactForm from '../../pages/ContactForm';

const ada = {
  id: 'c1',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@orion.test',
  phone: '0102030405',
  position: 'CTO',
  organizationId: 'o1',
  organization: { id: 'o1', name: 'Orion', createdAt: '', updatedAt: '' },
  createdAt: '',
  updatedAt: '',
};
const alan = { id: 'c2', firstName: 'Alan', lastName: 'Turing', email: 'alan@orion.test', createdAt: '', updatedAt: '' };

beforeEach(() => {
  vi.resetAllMocks();
  organizationService.getAll.mockResolvedValue([{ id: 'o1', name: 'Orion' }]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Liste des contacts', () => {
  it('affiche un message pendant le chargement', () => {
    contactService.getAll.mockReturnValue(new Promise(() => {}));
    renderWithProviders(<ContactList />);

    expect(screen.getByText('Loading contacts...')).toBeInTheDocument();
  });

  it('affiche les contacts avec leurs informations', async () => {
    contactService.getAll.mockResolvedValue([ada, alan]);
    renderWithProviders(<ContactList />);

    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('CTO')).toBeInTheDocument();
    expect(screen.getByText('Orion')).toBeInTheDocument();
    expect(screen.getByText('alan@orion.test')).toBeInTheDocument();
    // Téléphone et organisation absents remplacés par un tiret
    expect(screen.getAllByText('-')).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: 'Edit' })[0]).toHaveAttribute('href', '/contacts/c1/edit');
  });

  it("invite à créer un premier contact quand la liste est vide", async () => {
    contactService.getAll.mockResolvedValue([]);
    renderWithProviders(<ContactList />);

    expect(await screen.findByText(/No contacts found/)).toBeInTheDocument();
  });

  it("affiche une erreur si l'API ne répond pas", async () => {
    contactService.getAll.mockRejectedValue(new Error('Network Error'));
    renderWithProviders(<ContactList />);

    expect(await screen.findByText('Error loading contacts')).toBeInTheDocument();
  });

  it('supprime un contact après confirmation, puis recharge la liste', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    contactService.getAll.mockResolvedValue([ada]);
    contactService.delete.mockResolvedValue(undefined);
    renderWithProviders(<ContactList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    expect(contactService.delete).toHaveBeenCalledWith('c1');
    await waitFor(() => expect(contactService.getAll).toHaveBeenCalledTimes(2));
  });

  it("ne supprime rien si l'utilisateur annule", async () => {
    vi.stubGlobal('confirm', vi.fn(() => false));
    contactService.getAll.mockResolvedValue([ada]);
    renderWithProviders(<ContactList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    expect(contactService.delete).not.toHaveBeenCalled();
  });

  it('signale un échec de suppression', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    const alertMock = vi.fn();
    vi.stubGlobal('alert', alertMock);
    contactService.getAll.mockResolvedValue([ada]);
    contactService.delete.mockRejectedValue(new Error('500'));
    renderWithProviders(<ContactList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(alertMock).toHaveBeenCalledWith('Failed to delete contact'));
  });
});

describe('Formulaire de contact', () => {
  it('crée un contact, sans envoyer les champs facultatifs vides, puis revient à la liste', async () => {
    contactService.create.mockResolvedValue(ada);
    renderWithProviders(<ContactForm />, { route: '/contacts/new', path: '/contacts/new' });

    expect(screen.getByRole('heading', { name: 'Add Contact' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/First Name/), 'Ada');
    await userEvent.type(screen.getByLabelText(/Last Name/), 'Lovelace');
    await userEvent.type(screen.getByLabelText(/Email/), 'ada@orion.test');
    await userEvent.selectOptions(await screen.findByLabelText('Organization'), 'Orion');
    await userEvent.click(screen.getByRole('button', { name: 'Create Contact' }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/contacts$/));
    expect(contactService.create).toHaveBeenCalledWith({
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@orion.test',
      phone: undefined,
      position: undefined,
      organizationId: 'o1',
    });
    expect(contactService.getById).not.toHaveBeenCalled();
  });

  it('préremplit le formulaire en modification et enregistre les changements', async () => {
    contactService.getById.mockResolvedValue(ada);
    contactService.update.mockResolvedValue({ ...ada, position: 'CEO' });
    renderWithProviders(<ContactForm />, { route: '/contacts/c1/edit', path: '/contacts/:id/edit' });

    expect(screen.getByText('Loading contact...')).toBeInTheDocument();
    const position = await screen.findByLabelText('Position');
    expect(screen.getByLabelText(/First Name/)).toHaveValue('Ada');
    expect(screen.getByLabelText('Phone')).toHaveValue('0102030405');

    await userEvent.clear(position);
    await userEvent.type(position, 'CEO');
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(contactService.update).toHaveBeenCalledWith('c1', expect.objectContaining({ position: 'CEO' })));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/contacts$/));
  });

  it("affiche une erreur et reste sur le formulaire si l'enregistrement échoue", async () => {
    contactService.create.mockRejectedValue(new Error('400'));
    renderWithProviders(<ContactForm />, { route: '/contacts/new', path: '/contacts/new' });

    await userEvent.type(screen.getByLabelText(/First Name/), 'Ada');
    await userEvent.type(screen.getByLabelText(/Last Name/), 'Lovelace');
    await userEvent.type(screen.getByLabelText(/Email/), 'ada@orion.test');
    await userEvent.click(screen.getByRole('button', { name: 'Create Contact' }));

    expect(await screen.findByText('Failed to save contact. Please try again.')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/contacts/new');
  });

  it('revient à la liste avec le bouton Cancel', async () => {
    renderWithProviders(<ContactForm />, { route: '/contacts/new', path: '/contacts/new' });

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByTestId('location')).toHaveTextContent(/^\/contacts$/);
  });
});
