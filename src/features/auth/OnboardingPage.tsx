import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { AuthLayout } from './AuthLayout';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Checkbox } from '@/components/ui/Checkbox';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { FormAlert } from '@/components/shared/ErrorState';
import { LoadingIndicator } from '@/components/shared/LoadingIndicator';
import { useToast } from '@/components/ui/Toast';
import { errorMessage, fieldErrorsFrom } from '@/lib/format';
import { catalogApi, identityApi, qk } from '@/services/api';
import { useSessionStore } from '@/services/session';
import type { OrganisationCreate, OrganisationRole } from '@/types/api';

const STEPS = [
  'Organisation details',
  'Industry',
  'Location',
  'Business role',
  'Material interests',
  'Verification documents',
];

interface Prefill {
  company?: string;
  industry?: string;
  location?: string;
  role?: OrganisationRole;
}

export function OnboardingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const prefill = ((location.state ?? {}) as { prefill?: Prefill }).prefill ?? {};
  const setActiveOrganisationId = useSessionStore((state) => state.setActiveOrganisationId);

  const [step, setStep] = useState(0);
  const [orgName, setOrgName] = useState(prefill.company ?? '');
  const [industry, setIndustry] = useState(prefill.industry ?? '');
  const [addressLine, setAddressLine] = useState(prefill.location ?? '');
  const [city, setCity] = useState('Belagavi');
  const [state, setState] = useState('Karnataka');
  const [latitude, setLatitude] = useState('15.8497');
  const [longitude, setLongitude] = useState('74.4977');
  const [role, setRole] = useState<OrganisationRole>(prefill.role ?? 'both');
  const [interests, setInterests] = useState<string[]>(['mineral_fines', 'non_ferrous_metal']);
  const [docConfirmed, setDocConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const categories = useQuery({
    queryKey: qk.categories,
    queryFn: catalogApi.categories,
    staleTime: 5 * 60_000,
  });
  const me = useQuery({ queryKey: qk.me, queryFn: identityApi.me, staleTime: 60_000 });

  const createOrganisation = useMutation({
    mutationFn: (payload: OrganisationCreate) => identityApi.createOrganisation(payload),
    onSuccess: async (organisation) => {
      setActiveOrganisationId(organisation.id);
      await queryClient.invalidateQueries({ queryKey: qk.me });
      toast({
        title: 'Organisation created',
        description: `${organisation.name} is pending verification.`,
        variant: 'success',
      });
      navigate('/app/dashboard', { replace: true });
    },
    onError: (caught) => {
      setFieldErrors(fieldErrorsFrom(caught));
      setError(errorMessage(caught));
    },
  });

  const toggleInterest = (code: string) => {
    setInterests((previous) =>
      previous.includes(code) ? previous.filter((item) => item !== code) : [...previous, code]
    );
  };

  const validateStep = (): boolean => {
    const errors: Record<string, string> = {};
    if (step === 0 && orgName.trim().length < 2) errors.name = 'Enter the registered organisation name.';
    if (step === 2) {
      if (addressLine.trim().length < 2) errors.address_line = 'Enter the facility address.';
      const lat = Number(latitude);
      const lon = Number(longitude);
      if (Number.isNaN(lat) || lat < -90 || lat > 90) errors.latitude = 'Latitude must be between -90 and 90.';
      if (Number.isNaN(lon) || lon < -180 || lon > 180)
        errors.longitude = 'Longitude must be between -180 and 180.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleFinish = () => {
    if (!validateStep()) return;
    if (!docConfirmed) {
      setError('Confirm that the facility is part of the Belagavi industrial corridor before continuing.');
      return;
    }
    setError('');
    createOrganisation.mutate({
      name: orgName.trim(),
      industry: industry || null,
      org_role: role,
      address_line: addressLine.trim() || null,
      city: city || null,
      state: state || null,
      latitude: latitude ? Number(latitude) : null,
      longitude: longitude ? Number(longitude) : null,
      material_category_codes: interests,
    });
  };

  const hasOrganisation = (me.data?.organisations.length ?? 0) > 0;

  if (me.isPending) {
    return (
      <AuthLayout title="Facility Onboarding" subtitle="Loading your account…">
        <LoadingIndicator label="Loading account" />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Facility Onboarding"
      subtitle={`Step ${step + 1} of ${STEPS.length} · ${STEPS[step]}`}
    >
      {hasOrganisation && (
        <div className="mb-4 flex flex-col gap-2 rounded-md border border-[var(--border)] bg-[var(--surface-tertiary)] p-3 text-xs text-[var(--text-secondary)]">
          <span className="flex items-center gap-1.5 text-[var(--text-primary)]">
            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-success)]" />
            You already belong to an organisation.
          </span>
          <Button size="sm" variant="outline" onClick={() => navigate('/app/dashboard')}>
            Continue to workspace
          </Button>
        </div>
      )}

      <div className="mb-5 flex gap-1.5" aria-hidden>
        {STEPS.map((label, index) => (
          <div
            key={label}
            className={`h-1.5 flex-1 rounded-full transition-colors ${
              index <= step ? 'bg-[var(--accent)]' : 'bg-[var(--surface-secondary)]'
            }`}
          />
        ))}
      </div>

      <div className="space-y-4">
        {error && <FormAlert message={error} />}

        {step === 0 && (
          <div>
            <label htmlFor="onboarding-name" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Registered Organisation Name
            </label>
            <Input
              id="onboarding-name"
              value={orgName}
              onChange={(event) => setOrgName(event.target.value)}
              error={fieldErrors.name}
              placeholder="Belagavi Precision Castings"
            />
          </div>
        )}

        {step === 1 && (
          <div>
            <p className="mb-1.5 text-xs font-medium text-[var(--text-secondary)]">Primary Industrial Sector</p>
            <Select
              value={industry}
              onValueChange={setIndustry}
              placeholder="Select a sector"
              options={[
                { value: 'Foundry & Metallurgy', label: 'Foundry & Metallurgy' },
                { value: 'Polymers & Packaging', label: 'Polymers & Packaging' },
                { value: 'Construction & Precast', label: 'Construction & Precast' },
                { value: 'Chemical Processing', label: 'Chemical Processing' },
              ]}
            />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <div>
              <label htmlFor="onboarding-address" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                Facility Address
              </label>
              <Input
                id="onboarding-address"
                value={addressLine}
                onChange={(event) => setAddressLine(event.target.value)}
                error={fieldErrors.address_line}
                placeholder="Udyambag Industrial Area"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="onboarding-city" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  City
                </label>
                <Input id="onboarding-city" value={city} onChange={(event) => setCity(event.target.value)} />
              </div>
              <div>
                <label htmlFor="onboarding-state" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  State
                </label>
                <Input id="onboarding-state" value={state} onChange={(event) => setState(event.target.value)} />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="onboarding-lat" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Latitude
                </label>
                <Input
                  id="onboarding-lat"
                  inputMode="decimal"
                  value={latitude}
                  onChange={(event) => setLatitude(event.target.value)}
                  error={fieldErrors.latitude}
                />
              </div>
              <div>
                <label htmlFor="onboarding-lon" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Longitude
                </label>
                <Input
                  id="onboarding-lon"
                  inputMode="decimal"
                  value={longitude}
                  onChange={(event) => setLongitude(event.target.value)}
                  error={fieldErrors.longitude}
                />
              </div>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Coordinates are used only to compute matching distances and route estimates. They are
              never shown publicly.
            </p>
          </div>
        )}

        {step === 3 && (
          <div>
            <p className="mb-1.5 text-xs font-medium text-[var(--text-secondary)]">Network Role</p>
            <Select
              value={role}
              onValueChange={(value) => setRole(value as OrganisationRole)}
              options={[
                { value: 'supplier', label: 'Supplier' },
                { value: 'receiver', label: 'Receiver' },
                { value: 'both', label: 'Both' },
              ]}
            />
          </div>
        )}

        {step === 4 && (
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Select material streams of interest:
            </p>
            {categories.isPending && <LoadingIndicator label="Loading categories" />}
            {categories.isError && (
              <FormAlert message={errorMessage(categories.error)} tone="warning" />
            )}
            {(categories.data ?? []).map((category) => (
              <div key={category.id}>
                <Checkbox
                  checked={interests.includes(category.code)}
                  onCheckedChange={() => toggleInterest(category.code)}
                  label={category.name}
                />
              </div>
            ))}
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <div className="rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--surface-tertiary)] p-4 text-xs text-[var(--text-secondary)]">
              <Badge variant="outline" className="mb-2">Optional</Badge>
              <p>
                Upload GSTIN, Factory License, or Material Assay Certificates from the Inventory page
                after onboarding. Verification is reviewed by the platform team; this step does not
                grant verification.
              </p>
            </div>
            <Checkbox
              checked={docConfirmed}
              onCheckedChange={setDocConfirmed}
              label="I confirm this facility operates within the Belagavi industrial corridor."
            />
          </div>
        )}
      </div>

      <div className="mt-6 flex items-center justify-between border-t border-[var(--border)] pt-4">
        <Button
          variant="ghost"
          disabled={step === 0 || createOrganisation.isPending}
          onClick={() => setStep((current) => Math.max(0, current - 1))}
        >
          Back
        </Button>
        {step < STEPS.length - 1 ? (
          <Button
            variant="primary"
            onClick={() => {
              if (validateStep()) setStep((current) => current + 1);
            }}
          >
            Continue
          </Button>
        ) : (
          <Button variant="primary" onClick={handleFinish} disabled={createOrganisation.isPending}>
            {createOrganisation.isPending ? 'Creating…' : 'Enter Workspace'}
          </Button>
        )}
      </div>
    </AuthLayout>
  );
}
