import * as React from 'react';
import { cn } from '@/lib/utils';

export interface SectionHeaderProps {
  index?: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}

export function SectionHeader({ index, title, subtitle, action, className }: SectionHeaderProps) {
  return (
    <div className={cn('flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div>
        {index && (
          <span className="font-mono-tech text-xs uppercase tracking-[0.14em] text-[var(--accent-secondary)]">
            {index}
          </span>
        )}
        <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{subtitle}</p>
        )}
      </div>
      {action && <div>{action}</div>}
    </div>
  );
}
