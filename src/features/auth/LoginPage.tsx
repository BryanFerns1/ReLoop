import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthLayout } from './AuthLayout';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';

export function LoginPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes('@') || password.length < 6) {
      setError('Enter a valid business email and password (min 6 characters).');
      return;
    }
    setError('');
    toast({ title: 'Signed in', description: 'Welcome to ReLoop Belagavi.', variant: 'success' });
    navigate('/app/dashboard');
  };

  return (
    <AuthLayout
      title="Sign in to ReLoop"
      subtitle="Access your facility inventory, compatibility matches, and exchange ledger."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-md border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 px-3 py-2 text-xs text-[var(--status-error)]">
            {error}
          </div>
        )}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
            Business Email
          </label>
          <Input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="operations@facility.com"
          />
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-medium text-[var(--text-secondary)]">Password</label>
            <Link to="/forgot-password" className="text-xs text-[var(--accent)] hover:underline">
              Forgot password?
            </Link>
          </div>
          <Input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </div>
        <Button type="submit" variant="primary" className="w-full">
          Sign in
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
