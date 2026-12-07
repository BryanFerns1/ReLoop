import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/shared/PageHeader';
import { LoadingIndicator } from '@/components/shared/LoadingIndicator';
import { ErrorState, FormAlert } from '@/components/shared/ErrorState';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { useWorkspace } from '@/hooks/useWorkspace';
import { identityApi, qk } from '@/services/api';
import { signOut } from '@/services/authApi';
import { errorMessage, fieldErrorsFrom, titleCase } from '@/lib/format';

export function ProfilePage() {
  const { me, organisations } = useWorkspace();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (me.data) {
      setFullName(me.data.user.full_name ?? '');
      setPhone(me.data.user.phone ?? '');
    }
  }, [me.data]);

  const update = useMutation({
    mutationFn: () =>
      identityApi.updateMe({
        full_name: fullName.trim() || null,
        phone: phone.trim() || null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.me });
      toast({ title: 'Profile updated', variant: 'success' });
    },
    onError: (caught) => {
      setFieldErrors(fieldErrorsFrom(caught));
      setError(errorMessage(caught));
    },
  });

  const handleSignOut = async () => {
    setSigningOut(true);
    await signOut();
    queryClient.clear();
    navigate('/login', { replace: true });
  };

  if (me.isPending) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Account" title="User Profile" />
        <LoadingIndicator label="Loading profile" />
      </div>
    );
  }
  if (me.isError) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Account" title="User Profile" />
        <ErrorState error={me.error} onRetry={() => void me.refetch()} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account"
        title="User Profile"
        description="Manage your personal details and review your organisation memberships."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (update.isPending) return;
            if (fullName.trim() && fullName.trim().length < 2) {
              setFieldErrors({ full_name: 'Use at least 2 characters.' });
              return;
            }
            setFieldErrors({});
            setError('');
            update.mutate();
          }}
          className="max-w-lg space-y-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 lg:col-span-7"
          noValidate
        >
          {error && <FormAlert message={error} />}
          <div>
            <label htmlFor="profile-name" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Full Name
            </label>
            <Input
              id="profile-name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              error={fieldErrors.full_name}
              autoComplete="name"
            />
          </div>
          <div>
            <label htmlFor="profile-email" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Business Email
            </label>
            <Input id="profile-email" value={me.data!.user.email} readOnly disabled />
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              The email is controlled by the identity provider and cannot be edited here.
            </p>
          </div>
          <div>
            <label htmlFor="profile-phone" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Phone
            </label>
            <Input
              id="profile-phone"
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              error={fieldErrors.phone}
              autoComplete="tel"
            />
          </div>
          <Button type="submit" variant="primary" disabled={update.isPending}>
            {update.isPending ? 'Saving…' : 'Update Profile'}
          </Button>
        </form>

        <aside className="space-y-4 lg:col-span-5">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
            <h2 className="font-display text-base font-semibold">Memberships</h2>
            {organisations.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--text-secondary)]">No organisation membership yet.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {organisations.map((org) => {
                  const membership = me.data!.memberships.find(
                    (item) => item.organisation_id === org.id
                  );
                  return (
                    <li key={org.id} className="rounded-md bg-[var(--surface-tertiary)] p-3 text-xs">
                      <p className="font-medium text-[var(--text-primary)]">{org.name}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <Badge variant="outline">{titleCase(membership?.role ?? 'member')}</Badge>
                        <Badge variant={org.verification_status === 'verified' ? 'accent' : 'outline'}>
                          {titleCase(org.verification_status)}
                        </Badge>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
            <h2 className="font-display text-base font-semibold">Session</h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Signing out clears the local session. API access is revoked when the token expires.
            </p>
            <Button
              variant="outline"
              className="mt-3"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
            >
              {signingOut ? 'Signing out…' : 'Sign out'}
            </Button>
          </div>
        </aside>
      </div>
    </div>
  );
}
