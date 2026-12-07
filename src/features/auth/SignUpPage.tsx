import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { AuthLayout } from './AuthLayout';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { FormAlert } from '@/components/shared/ErrorState';
import { errorMessage, fieldErrorsFrom } from '@/lib/format';
import { signUp } from '@/services/authApi';
import { identityApi } from '@/services/api';
import type { OrganisationRole } from '@/types/api';

interface OnboardingPrefill {
  company: string;
  industry: string;
  location: string;
  role: OrganisationRole;
}

export function SignUpPage() {
  const navigate = useNavigate();
  const [submitted, setSubmitted] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [industry, setIndustry] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('Belagavi, Karnataka');
  const [role, setRole] = useState<OrganisationRole>('both');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    const nextErrors: Record<string, string> = {};
    if (fullName.trim().length < 2) nextErrors.full_name = 'Enter your full name.';
    if (!email.includes('@')) nextErrors.email = 'Enter a valid business email.';
    if (company.trim().length < 2) nextErrors.company = 'Enter your organisation name.';
    if (password.length < 6) nextErrors.password = 'Use at least 6 characters.';
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    setError('');
    try {
      const result = await signUp({ email, password, fullName: fullName.trim() });
      if (result.needsEmailConfirmation) {
        setSubmitted(true);
        return;
      }
      await identityApi.updateMe({ full_name: fullName.trim(), phone: phone.trim() || null });
      const prefill: OnboardingPrefill = { company: company.trim(), industry, location, role };
      let hasOrganisation = false;
      try {
        const me = await identityApi.me();
        hasOrganisation = me.organisations.length > 0;
      } catch {
        hasOrganisation = false;
      }
      navigate(hasOrganisation ? '/app/dashboard' : '/onboarding', {
        replace: true,
        state: hasOrganisation ? undefined : { prefill },
      });
    } catch (caught) {
      setFieldErrors(fieldErrorsFrom(caught));
      setError(errorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <AuthLayout
        title="Confirm your business email"
        subtitle="Supabase Auth sent a confirmation link to finish creating your account."
      >
        <div className="space-y-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-secondary)] text-[var(--accent)]">
            <MailCheck className="h-6 w-6" />
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            Open the link sent to <strong className="text-[var(--text-primary)]">{email}</strong>, then sign
            in to continue onboarding for{' '}
            <strong className="text-[var(--text-primary)]">{company}</strong>.
          </p>
          <div className="flex flex-col gap-2.5 pt-2">
            <Button variant="primary" onClick={() => navigate('/login')}>
              Go to sign in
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
      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        {error && <FormAlert message={error} />}
        <div>
          <label htmlFor="signup-name" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
            Full Name
          </label>
          <Input
            id="signup-name"
            autoComplete="name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            error={fieldErrors.full_name}
            placeholder="Aarav Kulkarni"
          />
        </div>
        <div>
          <label htmlFor="signup-email" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
            Business Email
          </label>
          <Input
            id="signup-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={fieldErrors.email}
            placeholder="aarav@company.com"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="signup-company" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Company
            </label>
            <Input
              id="signup-company"
              value={company}
              onChange={(event) => setCompany(event.target.value)}
              error={fieldErrors.company}
              placeholder="Facility Name"
            />
          </div>
          <div>
            <label htmlFor="signup-industry" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Industry
            </label>
            <Input
              id="signup-industry"
              value={industry}
              onChange={(event) => setIndustry(event.target.value)}
              placeholder="Foundry / Polymers"
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="signup-phone" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Phone
            </label>
            <Input
              id="signup-phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="+91 98XXX XXXXX"
            />
          </div>
          <div>
            <label htmlFor="signup-location" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Location
            </label>
            <Input
              id="signup-location"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            />
          </div>
        </div>
        <div>
          <p className="mb-1 text-xs font-medium text-[var(--text-secondary)]">Organisation Role</p>
          <Select
            value={role}
            onValueChange={(value) => setRole(value as OrganisationRole)}
            options={[
              { value: 'supplier', label: 'Supplier (Material Generator)' },
              { value: 'receiver', label: 'Receiver (Secondary Input)' },
              { value: 'both', label: 'Both (Supplier & Receiver)' },
            ]}
          />
        </div>
        <div>
          <label htmlFor="signup-password" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
            Password
          </label>
          <Input
            id="signup-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={fieldErrors.password}
            placeholder="Min 6 characters"
          />
        </div>
        <Button type="submit" variant="primary" className="w-full mt-2" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create Account'}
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
