import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { identityApi, qk } from '@/services/api';
import { useSessionStore } from '@/services/session';
import { useEffect } from 'react';
import type { MemberRole, OrganisationRead } from '@/types/api';

/** Current user, memberships and the resolved active organisation. */
export function useWorkspace() {
  const activeOrganisationId = useSessionStore((state) => state.activeOrganisationId);
  const setActiveOrganisationId = useSessionStore((state) => state.setActiveOrganisationId);

  const me = useQuery({ queryKey: qk.me, queryFn: identityApi.me, staleTime: 60_000 });

  const organisations: OrganisationRead[] = me.data?.organisations ?? [];
  const activeOrganisation = useMemo(
    () => organisations.find((org) => org.id === activeOrganisationId) ?? organisations[0] ?? null,
    [organisations, activeOrganisationId]
  );

  useEffect(() => {
    if (activeOrganisation && activeOrganisation.id !== activeOrganisationId) {
      setActiveOrganisationId(activeOrganisation.id);
    }
  }, [activeOrganisation, activeOrganisationId, setActiveOrganisationId]);

  const role: MemberRole | null = useMemo(() => {
    if (!activeOrganisation || !me.data) return null;
    const membership = me.data.memberships.find(
      (item) => item.organisation_id === activeOrganisation.id
    );
    return membership?.role ?? null;
  }, [activeOrganisation, me.data]);

  const canManage = role === 'owner' || role === 'admin';
  const isOwner = role === 'owner';
  const canWrite = role === 'owner' || role === 'admin' || role === 'member';

  return { me, organisations, activeOrganisation, role, canManage, isOwner, canWrite };
}
