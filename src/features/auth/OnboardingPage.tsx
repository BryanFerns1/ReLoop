import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthLayout } from './AuthLayout';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Checkbox } from '@/components/ui/Checkbox';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';

const STEPS = [
  'Organisation details',
  'Industry',
  'Location',
  'Business role',
  'Material interests',
  'Verification documents',
];

export function OnboardingPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [orgName, setOrgName] = useState('Belagavi Precision Castings');
  const [industry, setIndustry] = useState('Foundry & Metallurgy');
  const [location, setLocation] = useState('Udyambag Industrial Area, Belagavi');
  const [role, setRole] = useState('Both');
  const [interests, setInterests] = useState<string[]>(['Mineral Fines', 'Non-Ferrous Metal']);
  const [docConfirmed, setDocConfirmed] = useState(true);

  const toggleInterest = (item: string) => {
    setInterests((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const handleFinish = () => {
    toast({
      title: 'Onboarding complete',
      description: 'Your facility workspace is ready.',
      variant: 'success',
    });
    navigate('/app/dashboard');
  };

  return (
    <AuthLayout
      title="Facility Onboarding"
      subtitle={`Step ${step + 1} of ${STEPS.length} · ${STEPS[step]}`}
    >
      <div className="mb-5 flex gap-1.5">
        {STEPS.map((label, idx) => (
          <div
            key={label}
            className={`h-1.5 flex-1 rounded-full transition-colors ${
              idx <= step ? 'bg-[var(--accent)]' : 'bg-[var(--surface-secondary)]'
            }`}
          />
        ))}
      </div>

      <div className="space-y-4">
        {step === 0 && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Registered Organisation Name
            </label>
            <Input value={orgName} onChange={(e) => setOrgName(e.target.value)} />
          </div>
        )}

        {step === 1 && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Primary Industrial Sector
            </label>
            <Select
              value={industry}
              onValueChange={setIndustry}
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
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Facility Location
            </label>
            <Input value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
        )}

        {step === 3 && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Network Role
            </label>
            <Select
              value={role}
              onValueChange={setRole}
              options={[
                { value: 'Supplier', label: 'Supplier' },
                { value: 'Receiver', label: 'Receiver' },
                { value: 'Both', label: 'Both' },
              ]}
            />
          </div>
        )}

        {step === 4 && (
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Select material streams of interest:
            </p>
            {['Mineral Fines', 'Non-Ferrous Metal', 'Polymers', 'Industrial Slag'].map((item) => (
              <div key={item}>
                <Checkbox
                  checked={interests.includes(item)}
                  onCheckedChange={() => toggleInterest(item)}
                  label={item}
                />
              </div>
            ))}
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <div className="rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--surface-tertiary)] p-4 text-xs text-[var(--text-secondary)]">
              <Badge variant="outline" className="mb-2">Optional in Demo</Badge>
              <p>Upload GSTIN, Factory License, or Material Assay Certificates for faster verification.</p>
            </div>
            <Checkbox
              checked={docConfirmed}
              onCheckedChange={setDocConfirmed}
              label="I confirm this facility operates within the Belagavi industrial corridor."
            />
          </div>
        )}
      </div>

      <div className="mt-6 flex items-center justify-between pt-4 border-t border-[var(--border)]">
        <Button
          variant="ghost"
          disabled={step === 0}
          onClick={() => setStep((s) => Math.max(0, s - 1))}
        >
          Back
        </Button>
        {step < STEPS.length - 1 ? (
          <Button variant="primary" onClick={() => setStep((s) => s + 1)}>
            Continue
          </Button>
        ) : (
          <Button variant="primary" onClick={handleFinish}>
            Enter Workspace
          </Button>
        )}
      </div>
    </AuthLayout>
  );
}
