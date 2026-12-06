import * as React from 'react';
import { cn } from '@/lib/utils';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, error, ...props }, ref) => {
    return (
      <div className="w-full">
        <textarea
          ref={ref}
          className={cn(
            'flex min-h-[96px] w-full rounded-md border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--input-focus)] disabled:cursor-not-allowed disabled:opacity-50',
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

Textarea.displayName = 'Textarea';
