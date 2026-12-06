import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { AuthLayout } from './AuthLayout';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import type { OrganisationRole } from '@/types/platform';

export function SignUpPage() {
  const navigate = useNavigate();
  const [submitted, setSubmitted] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [industry, setIndustry] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('Belagavi, Karnataka');
  const [role, setRole] = useState<OrganisationRole>('Both');
  const [password, setPassword] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName || !email || !company || password.length < 6) return;
    setSubmitted(true);
  };

  if (submitted) {
    return (
      <AuthLayout
        title="Verify your business email"
        subtitle="A verification link has been prepared for your facility account."
      >
        <div className="space-y-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-secondary)] text-[var(--accent)]">
            <MailCheck className="h-6 w-6" />
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            We sent a confirmation link to <strong className="text-[var(--text-primary)]">{email}</strong> for{' '}
            <strong className="text-[var(--text-primary)]">{company}</strong>.
          </p>
          <div className="flex flex-col gap-2.5 pt-2">
            <Button variant="primary" onClick={() => navigate('/onboarding')}>
              Continue to Onboarding
            </Button>
            <Button variant="ghost" onClick={() => setSubmitted(false)}>
              Edit registration details
            </Button>
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Join ReLoop Belagavi"
      subtitle="Register your organisation to list or source industrial materials."
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">Full Name</label>
          <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Aarav Kulkarni" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">Business Email</label>
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="aarav@company.com" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">Company</label>
            <Input required value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Facility Name" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">Industry</label>
            <Input required value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Foundry / Polymers" />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">Phone</label>
            <Input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98XXX XXXXX" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">Location</label>
            <Input required value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">Organisation Role</label>
          <Select
            value={role}
            onValueChange={(v) => setRole(v as OrganisationRole)}
            options={[
              { value: 'Supplier', label: 'Supplier (Material Generator)' },
              { value: 'Receiver', label: 'Receiver (Secondary Input)' },
              { value: 'Both', label: 'Both (Supplier & Receiver)' },
            ]}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">Password</label>
          <Input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Min 6 characters" />
        </div>
        <Button type="submit" variant="primary" className="w-full mt-2">
          Create Account
        </Button>
      </form>

      <p className="mt-5 text-center text-xs text-[var(--text-secondary)]">
        Already registered?{' '}
        <Link to="/login" className="font-medium text-[var(--accent)] hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
