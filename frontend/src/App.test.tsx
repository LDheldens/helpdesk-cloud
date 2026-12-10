import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { AuthProvider } from './auth/AuthProvider';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('App smoke test', () => {
  it('shows the Spanish login form to anonymous visitors on a protected route', async () => {
    vi.stubGlobal('fetch', vi.fn());
    renderAt('/');

    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(screen.getByLabelText('Correo electrónico')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Regístrate' })).toHaveAttribute('href', '/registro');
  });

  it('renders the registration form in Spanish', async () => {
    renderAt('/registro');
    expect(await screen.findByRole('heading', { name: 'Crear cuenta' })).toBeInTheDocument();
  });
});

describe('App authenticated smoke test', () => {
  it('shows the projects workspace for a signed-in user', async () => {
    localStorage.setItem('helpdesk.token', 'test-token');
    const user = {
      id: 'u1',
      email: 'admin@example.com',
      full_name: 'Admin Demo',
      role: 'admin',
      is_active: true,
      created_at: new Date().toISOString(),
    };
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/me')) return Promise.resolve(new Response(JSON.stringify(user), { status: 200, headers: { 'Content-Type': 'application/json' } }));
        if (url.endsWith('/projects')) return Promise.resolve(new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } }));
        return Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }),
    );

    renderAt('/');

    expect(await screen.findByRole('heading', { name: 'Mis proyectos' })).toBeInTheDocument();
    expect(await screen.findByText('Aún no tienes proyectos')).toBeInTheDocument();
    expect(screen.getByTestId('served-by')).toHaveTextContent('Atendido por');
  });
});
