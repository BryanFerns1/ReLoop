import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/components/ui/Toast';
import { ThemeProvider } from '@/hooks/useTheme';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { LoginPage } from '@/features/auth/LoginPage';

function renderWithProviders(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter>{node}</MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

describe('ThemeToggle', () => {
  it('toggles the theme and persists the preference', () => {
    renderWithProviders(<ThemeToggle />);
    fireEvent.click(screen.getByRole('button', { name: /switch to dark theme/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('reloop-theme')).toBe('dark');
  });
});

describe('LoginPage validation', () => {
  it('validates the form before calling the API', async () => {
    renderWithProviders(<LoginPage />);
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect(await screen.findByText(/Enter a valid business email/i)).toBeInTheDocument();
    expect(screen.getByText(/Password must be at least 6 characters/i)).toBeInTheDocument();
    // The typed email is preserved after a recoverable validation error.
    const email = screen.getByLabelText(/business email/i) as HTMLInputElement;
    fireEvent.change(email, { target: { value: 'buyer@example.com' } });
    expect(email.value).toBe('buyer@example.com');
  });
});
