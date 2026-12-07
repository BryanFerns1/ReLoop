import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/shared/PageHeader';
import { DataTable } from '@/components/shared/DataTable';
import { LoadingIndicator } from '@/components/shared/LoadingIndicator';
import { ErrorState, FormAlert } from '@/components/shared/ErrorState';
import { Pagination } from '@/components/shared/Pagination';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { useWorkspace } from '@/hooks/useWorkspace';
import { identityApi, qk } from '@/services/api';
import { errorMessage, fieldErrorsFrom, formatDateTime, titleCase } from '@/lib/format';
import { MEMBER_ROLES, type MemberRole } from '@/types/api';

export function SettingsPage() {
  const { activeOrganisation, canManage, isOwner, role, me } = useWorkspace();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [form, setForm] = useState({
    name: '',
    industry: '',
    address_line: '',
    city: '',
    state: '',
    latitude: '',
    longitude: '',
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [auditPage, setAuditPage] = useState(1);

  useEffect(() => {
    if (!activeOrganisation) return;
    setForm({
      name: activeOrganisation.name,
      industry: activeOrganisation.industry ?? '',
      address_line: activeOrganisation.address_line ?? '',
      city: activeOrganisation.city ?? '',
      state: activeOrganisation.state ?? '',
      latitude: activeOrganisation.latitude === null ? '' : String(activeOrganisation.latitude),
      longitude: activeOrganisation.longitude === null ? '' : String(activeOrganisation.longitude),
    });
  }, [activeOrganisation]);

  const orgId = activeOrganisation?.id;

  const members = useQuery({
    queryKey: ['members', orgId],
    queryFn: () => identityApi.listMembers(orgId!, { page: 1, page_size: 50 }),
    enabled: Boolean(orgId),
  });

  const audit = useQuery({
    queryKey: ['audit', orgId, auditPage],
    queryFn: () => identityApi.listAuditEvents(orgId!, { page: auditPage, page_size: 10 }),
    enabled: Boolean(orgId) && canManage,
    placeholderData: keepPreviousData,
  });

  const updateOrg = useMutation({
    mutationFn: () =>
      identityApi.updateOrganisation(orgId!, {
        name: form.name.trim(),
        industry: form.industry.trim() || null,
        address_line: form.address_line.trim() || null,
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        latitude: form.latitude ? Number(form.latitude) : null,
        longitude: form.longitude ? Number(form.longitude) : null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.me });
      toast({ title: 'Organisation updated', variant: 'success' });
    },
    onError: (caught) => {
      setFieldErrors(fieldErrorsFrom(caught));
      setError(errorMessage(caught));
    },
  });

  const changeRole = useMutation({
    mutationFn: ({ memberId, memberRole }: { memberId: string; memberRole: MemberRole }) =>
      identityApi.updateMemberRole(orgId!, memberId, {
        role: memberRole,
        reason: 'Role changed in workspace settings.',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['members', orgId] });
      void queryClient.invalidateQueries({ queryKey: qk.me });
      toast({ title: 'Member role updated', variant: 'success' });
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  if (!activeOrganisation) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Workspace" title="Organisation Settings" />
        <p className="text-sm text-[var(--text-secondary)]">
          Create or join an organisation before managing settings.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace · Role-aware"
        title="Organisation Settings"
        description="Facility details, team access and the organisation audit history."
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">Your role: {titleCase(role ?? 'member')}</Badge>
        <Badge variant={activeOrganisation.verification_status === 'verified' ? 'accent' : 'outline'}>
          Verification: {titleCase(activeOrganisation.verification_status)}
        </Badge>
      </div>

      <FormAlert
        tone="info"
        message="Verification is reviewed by the platform team. Organisation admins cannot verify themselves from this page."
      />

      {error && <FormAlert message={error} />}

      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!canManage || updateOrg.isPending) return;
            const errors: Record<string, string> = {};
            if (form.name.trim().length < 2) errors.name = 'At least 2 characters.';
            for (const key of ['latitude', 'longitude'] as const) {
              if (form[key] && Number.isNaN(Number(form[key]))) errors[key] = 'Must be a number.';
            }
            if (form.latitude && Math.abs(Number(form.latitude)) > 90) errors.latitude = 'Between -90 and 90.';
            if (form.longitude && Math.abs(Number(form.longitude)) > 180)
              errors.longitude = 'Between -180 and 180.';
            setFieldErrors(errors);
            if (Object.keys(errors).length > 0) return;
            setError('');
            updateOrg.mutate();
          }}
          className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 lg:col-span-7"
          noValidate
        >
          <h2 className="font-display text-lg font-semibold">Facility details</h2>
          <div>
            <label htmlFor="org-name" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Organisation name
            </label>
            <Input
              id="org-name"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              error={fieldErrors.name}
              disabled={!canManage}
            />
          </div>
          <div>
            <label htmlFor="org-industry" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Industry
            </label>
            <Input
              id="org-industry"
              value={form.industry}
              onChange={(event) => setForm({ ...form, industry: event.target.value })}
              disabled={!canManage}
            />
          </div>
          <div>
            <label htmlFor="org-address" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Address
            </label>
            <Input
              id="org-address"
              value={form.address_line}
              onChange={(event) => setForm({ ...form, address_line: event.target.value })}
              disabled={!canManage}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="org-city" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                City
              </label>
              <Input
                id="org-city"
                value={form.city}
                onChange={(event) => setForm({ ...form, city: event.target.value })}
                disabled={!canManage}
              />
            </div>
            <div>
              <label htmlFor="org-state" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                State
              </label>
              <Input
                id="org-state"
                value={form.state}
                onChange={(event) => setForm({ ...form, state: event.target.value })}
                disabled={!canManage}
              />
            </div>
            <div>
              <label htmlFor="org-lat" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Latitude
              </label>
              <Input
                id="org-lat"
                inputMode="decimal"
                value={form.latitude}
                onChange={(event) => setForm({ ...form, latitude: event.target.value })}
                error={fieldErrors.latitude}
                disabled={!canManage}
              />
            </div>
            <div>
              <label htmlFor="org-lon" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Longitude
              </label>
              <Input
                id="org-lon"
                inputMode="decimal"
                value={form.longitude}
                onChange={(event) => setForm({ ...form, longitude: event.target.value })}
                error={fieldErrors.longitude}
                disabled={!canManage}
              />
            </div>
          </div>
          {canManage ? (
            <Button type="submit" variant="primary" disabled={updateOrg.isPending}>
              {updateOrg.isPending ? 'Saving…' : 'Save changes'}
            </Button>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">
              Only owners and admins can edit organisation details.
            </p>
          )}
        </form>

        <section className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 lg:col-span-5">
          <h2 className="font-display text-lg font-semibold">Members</h2>
          {members.isPending ? (
            <LoadingIndicator label="Loading members" />
          ) : members.isError ? (
            <ErrorState error={members.error} onRetry={() => void members.refetch()} />
          ) : (members.data?.items.length ?? 0) === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">No members found.</p>
          ) : (
            <ul className="space-y-2">
              {members.data!.items.map((member) => {
                const isSelf = me.data?.user.id === member.user_id;
                return (
                  <li key={member.id} className="rounded-md bg-[var(--surface-tertiary)] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tech text-[10px] text-[var(--text-secondary)]">
                        {member.user_id.slice(0, 8)}
                        {isSelf ? ' · you' : ''}
                      </span>
                      <Badge variant="outline">{titleCase(member.status)}</Badge>
                    </div>
                    <div className="mt-2">
                      {isOwner && !isSelf ? (
                        <Select
                          value={member.role}
                          onValueChange={(value) =>
                            changeRole.mutate({ memberId: member.id, memberRole: value as MemberRole })
                          }
                          options={MEMBER_ROLES.map((item) => ({ value: item, label: titleCase(item) }))}
                          className="h-8 text-xs"
                        />
                      ) : (
                        <Badge variant={member.role === 'owner' ? 'accent' : 'outline'}>
                          {titleCase(member.role)}
                        </Badge>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-[11px] text-[var(--text-secondary)]">
            An organisation always keeps at least one owner.
          </p>
        </section>
      </div>

      {canManage && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold">Audit history</h2>
          {audit.isPending ? (
            <LoadingIndicator label="Loading audit history" />
          ) : audit.isError ? (
            <ErrorState error={audit.error} onRetry={() => void audit.refetch()} />
          ) : (audit.data?.items.length ?? 0) === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">No audit events recorded yet.</p>
          ) : (
            <>
              <DataTable
                data={audit.data!.items}
                keyExtractor={(row) => row.id}
                columns={[
                  { key: 'action', header: 'Action', render: (row) => titleCase(row.action) },
                  {
                    key: 'state',
                    header: 'Transition',
                    render: (row) =>
                      row.from_state || row.to_state
                        ? `${titleCase(row.from_state)} → ${titleCase(row.to_state)}`
                        : '—',
                  },
                  { key: 'entity_type', header: 'Entity', render: (row) => titleCase(row.entity_type) },
                  { key: 'reason', header: 'Reason', render: (row) => row.reason ?? '—' },
                  {
                    key: 'created_at',
                    header: 'When',
                    render: (row) => formatDateTime(row.created_at),
                  },
                ]}
              />
              <Pagination
                page={audit.data!.page}
                pages={audit.data!.pages}
                total={audit.data!.total}
                hasNext={audit.data!.has_next}
                onPageChange={setAuditPage}
                itemLabel="events"
              />
            </>
          )}
        </section>
      )}
    </div>
  );
}
