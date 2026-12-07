import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { AuthLayout } from './AuthLayout';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { FormAlert } from '@/components/shared/ErrorState';
import { errorMessage, fieldErrorsFrom } from '@/lib/format';
import { consumeSessionExpired } from '@/services/session';
import { signIn } from '@/services/authApi';
import { identityApi } from '@/services/api';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const state = (location.state ?? {}) as { from?: string; reason?: string };
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState(
    state.reason === 'expired' || consumeSessionExpired()
      ? 'Your session expired. Sign in again to continue.'
      : ''
  );
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    const nextErrors: Record<string, string> = {};
    if (!email.includes('@')) nextErrors.email = 'Enter a valid business email.';
    if (password.length < 6) nextErrors.password = 'Password must be at least 6 characters.';
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    setError('');
    try {
      await signIn({ email, password });
      const me = await identityApi.me();
      queryClient.setQueryData(['me'], me);
      toast({ title: 'Signed in', description: `Welcome back, ${me.user.full_name ?? me.user.email}.`, variant: 'success' });
      const target =
        me.organisations.length === 0 ? '/onboarding' : state.from && state.from.startsWith('/app') ? state.from : '/app/dashboard';
      navigate(target, { replace: true });
    } catch (caught) {
      setFieldErrors(fieldErrorsFrom(caught));
      setError(errorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in to ReLoop"
      subtitle="Access your facility inventory, compatibility matches, and exchange ledger."
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <FormAlert message={error} />}
        <div>
          <label htmlFor="login-email" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
            Business Email
          </label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={fieldErrors.email}
            placeholder="operations@facility.com"
          />
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="login-password" className="text-xs font-medium text-[var(--text-secondary)]">
              Password
            </label>
            <Link to="/forgot-password" className="text-xs text-[var(--accent)] hover:underline">
              Forgot password?
            </Link>
          </div>
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={fieldErrors.password}
            placeholder="••••••••"
          />
        </div>
        <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <p className="mt-6 text-center text-xs text-[var(--text-secondary)]">
        New to ReLoop?{' '}
        <Link to="/sign-up" className="font-medium text-[var(--accent)] hover:underline">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
