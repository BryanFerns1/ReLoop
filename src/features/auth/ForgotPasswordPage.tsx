import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthLayout } from './AuthLayout';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { FormAlert } from '@/components/shared/ErrorState';
import { errorMessage } from '@/lib/format';
import { requestPasswordReset } from '@/services/authApi';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'sent' | 'unavailable'>('idle');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (!email.includes('@')) {
      setError('Enter a valid business email.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const result = await requestPasswordReset(email);
      setStatus(result);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Reset password"
      subtitle="Enter your business email to receive password recovery instructions."
    >
      {status === 'sent' ? (
        <div className="space-y-4 text-sm text-[var(--text-secondary)]">
          <p>
            If an account exists for <strong className="text-[var(--text-primary)]">{email}</strong>, the
            identity provider will send a recovery link. Follow that link to choose a new password.
          </p>
          <Link to="/login" className="block">
            <Button variant="primary" className="w-full">Return to Sign in</Button>
          </Link>
        </div>
      ) : status === 'unavailable' ? (
        <div className="space-y-4 text-sm text-[var(--text-secondary)]">
          <FormAlert
            tone="info"
            message="Local development mode creates accounts on first sign-in and has no password to reset. Use environment-configured Supabase Auth for real password recovery."
          />
          <Link to="/login" className="block">
            <Button variant="primary" className="w-full">Return to Sign in</Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && <FormAlert message={error} />}
          <div>
            <label htmlFor="reset-email" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Business Email
            </label>
            <Input
              id="reset-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="operations@facility.com"
            />
          </div>
          <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
            {submitting ? 'Sending…' : 'Send Reset Link'}
          </Button>
          <p className="text-center text-xs text-[var(--text-secondary)]">
            <Link to="/login" className="text-[var(--accent)] hover:underline">
              Back to Sign in
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}
