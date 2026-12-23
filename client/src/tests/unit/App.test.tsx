import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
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

import App from '../../App';
import Dashboard from '../../pages/Dashboard';
import Layout from '../../components/Layout';
import Card from '../../components/Card';

beforeEach(() => {
  vi.resetAllMocks();
  contactService.getStats.mockResolvedValue({ total: 12 });
  organizationService.getStats.mockResolvedValue({ total: 3 });
  contactService.getAll.mockResolvedValue([]);
  organizationService.getAll.mockResolvedValue([]);
});

describe('Tableau de bord', () => {
  it('affiche un message pendant le chargement des statistiques', () => {
    contactService.getStats.mockReturnValue(new Promise(() => {}));
    renderWithProviders(<Dashboard />);

    expect(screen.getByText('Loading...')).toBeInTheDocument();
  });

  it('affiche le nombre de contacts et d’organisations', async () => {
    renderWithProviders(<Dashboard />);

    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('affiche 0 si les statistiques sont indisponibles', async () => {
    contactService.getStats.mockRejectedValue(new Error('500'));
    organizationService.getStats.mockRejectedValue(new Error('500'));
    renderWithProviders(<Dashboard />);

    expect(await screen.findAllByText('0')).toHaveLength(2);
  });
});

describe('Mise en page', () => {
  it('met en évidence le lien de la page courante', () => {
    render(
      <MemoryRouter initialEntries={['/contacts']}>
        <Layout>
          <p>Contenu</p>
        </Layout>
      </MemoryRouter>,
    );

    expect(screen.getByText('Contenu')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Contacts' })).toHaveClass('border-primary-500');
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveClass('border-transparent');
    expect(screen.getByRole('link', { name: 'Organizations' })).toHaveClass('border-transparent');
  });

  it('affiche le titre facultatif des cartes', () => {
    render(<Card title="Titre">Corps</Card>);

    expect(screen.getByRole('heading', { name: 'Titre' })).toBeInTheDocument();
    expect(screen.getByText('Corps')).toBeInTheDocument();
  });
});

describe('Application', () => {
  it('démarre sur le tableau de bord et navigue entre les pages', async () => {
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: 'Contacts' }));
    expect(await screen.findByRole('heading', { name: 'Contacts' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: 'Add Contact' }));
    expect(await screen.findByRole('heading', { name: 'Add Contact' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: 'Organizations' }));
    expect(await screen.findByRole('heading', { name: 'Organizations' })).toBeInTheDocument();
  });
});
