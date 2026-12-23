import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

/** Affiche le chemin courant, pour vérifier les redirections */
function LocationDisplay() {
  return <div data-testid="location">{useLocation().pathname}</div>;
}

interface Options {
  /** URL de départ, par exemple /contacts/c1/edit */
  route?: string;
  /** Modèle de route du composant, par exemple /contacts/:id/edit */
  path?: string;
}

/** Rend un composant avec React Query (sans nouvelle tentative) et le routeur */
export function renderWithProviders(ui: ReactElement, { route = '/', path = '/' }: Options = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path={path} element={ui} />
          <Route path="*" element={null} />
        </Routes>
        <LocationDisplay />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
