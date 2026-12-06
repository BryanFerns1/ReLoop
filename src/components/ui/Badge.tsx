import * as React from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'accent' | 'warm' | 'outline';
}

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-sm px-2.5 py-0.5 font-mono-tech text-[11px] font-medium uppercase tracking-wider transition-colors',
        {
          'bg-[var(--badge-bg)] text-[var(--badge-fg)]': variant === 'default',
          'bg-[var(--accent)] text-[var(--text-on-accent)]': variant === 'accent',
          'bg-[var(--warm-accent)] text-[#171C19]': variant === 'warm',
          'border border-[var(--border)] text-[var(--text-secondary)]': variant === 'outline',
        },
        className
      )}
      {...props}
    />
  );
}
