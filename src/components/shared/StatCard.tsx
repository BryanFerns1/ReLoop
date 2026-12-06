import * as React from 'react';
import { cn } from '@/lib/utils';
import { TiltCard } from '@/components/ui/be-ui-tilt-card';

export interface StatCardProps {
  label: string;
  value: string;
  delta?: string;
  icon?: React.ReactNode;
  className?: string;
}

export function StatCard({ label, value, delta, icon, className }: StatCardProps) {
  return (
    <TiltCard
      className={cn(
        'rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)]',
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[var(--text-secondary)]">
          {label}
        </span>
        {icon && <span className="text-[var(--accent-secondary)]">{icon}</span>}
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-2">
        <span className="font-display text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          {value}
        </span>
        {delta && (
          <span className="font-mono-tech text-xs text-[var(--accent)]">{delta}</span>
        )}
      </div>
    </TiltCard>
  );
}
