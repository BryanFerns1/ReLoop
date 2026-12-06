import * as React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, error, ...props }, ref) => {
    return (
      <div className="w-full">
        <input
          ref={ref}
          className={cn(
            'flex h-10 w-full rounded-md border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--input-focus)] disabled:cursor-not-allowed disabled:opacity-50',
            error && 'border-[var(--status-error)] focus-visible:ring-[var(--status-error)]',
            className
          )}
          {...props}
        />
        {error && <p className="mt-1 text-xs text-[var(--status-error)]">{error}</p>}
      </div>
    );
  }
);

Input.displayName = 'Input';
