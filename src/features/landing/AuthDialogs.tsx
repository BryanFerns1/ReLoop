import React, { useState } from 'react';
import { Dialog, DialogContent } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';

interface AuthDialogsProps {
  signInOpen: boolean;
  onSignInOpenChange: (open: boolean) => void;
  joinOpen: boolean;
  onJoinOpenChange: (open: boolean) => void;
}

export function AuthDialogs({
  signInOpen,
  onSignInOpenChange,
  joinOpen,
  onJoinOpenChange,
}: AuthDialogsProps) {
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [orgName, setOrgName] = useState('');
  const [role, setRole] = useState('generator');

  const handleSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    onSignInOpenChange(false);
    toast({
      title: 'Sign-in request noted',
      description: 'Authentication portals will be activated in the next phase.',
      variant: 'success',
    });
    setEmail('');
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgName.trim() || !email.trim()) return;
    onJoinOpenChange(false);
    toast({
      title: 'Network request received',
      description: `${orgName} has been queued for Belagavi network onboarding.`,
      variant: 'success',
    });
    setOrgName('');
    setEmail('');
  };

  return (
    <>
      <Dialog open={signInOpen} onOpenChange={onSignInOpenChange}>
        <DialogContent
          title="Sign in to ReLoop"
          description="Access your material inventory, compatibility matches, and exchange records."
        >
          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                Work Email
              </label>
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => onSignInOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Continue
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={joinOpen} onOpenChange={onJoinOpenChange}>
        <DialogContent
          title="Join the Belagavi Network"
          description="Register your industrial facility to list residual streams or source verified secondary materials."
        >
          <form onSubmit={handleJoin} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                Organization / Facility Name
              </label>
              <Input
                required
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="e.g. Belagavi Precision Castings"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                Primary Role
              </label>
              <Select
                value={role}
                onValueChange={setRole}
                options={[
                  { value: 'generator', label: 'Material Generator (By-products)' },
                  { value: 'receiver', label: 'Receiving Industry (Secondary Input)' },
                  { value: 'processor', label: 'Verification & Processing Partner' },
                ]}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                Contact Email
              </label>
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operations@facility.com"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => onJoinOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Request Onboarding
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
