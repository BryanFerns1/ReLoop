import { cn } from '@/lib/utils';

export function LoadingIndicator({ label = 'Loading', className }: { label?: string; className?: string }) {
  return (
    <div className={cn('inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]', className)} role="status">
      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)]" />
      <span className="font-mono-tech uppercase tracking-wider">{label}</span>
    </div>
  );
} 