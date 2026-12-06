import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthLayout } from './AuthLayout';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes('@')) return;
    setSent(true);
  };

  return (
    <AuthLayout
      title="Reset password"
      subtitle="Enter your business email to receive password recovery instructions."
    >
      {sent ? (
        <div className="space-y-4 text-sm text-[var(--text-secondary)]">
          <p>
            If an account exists for <strong className="text-[var(--text-primary)]">{email}</strong>,
            recovery instructions have been dispatched.
          </p>
          <Link to="/login" className="block">
            <Button variant="primary" className="w-full">Return to Sign in</Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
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
          <Button type="submit" variant="primary" className="w-full">
            Send Reset Link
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
