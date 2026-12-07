import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { errorMessage } from '@/lib/format';
import { isApiError } from '@/services/http';

export function ErrorState({
  error,
  onRetry,
  title,
  className,
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
  className?: string;
}) {
  const status = isApiError(error) ? error.status : 0;
  const heading =
    title ??
    (status === 401
      ? 'Session expired'
      : status === 403
        ? 'Not permitted'
        : status === 404
          ? 'Not found'
          : status >= 500
            ? 'Server unavailable'
            : 'Could not load this data');

  return (
    <div
      role="alert"
      className={`flex flex-col items-start gap-3 rounded-lg border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 p-5 ${className ?? ''}`}
    >
      <div className="flex items-center gap-2 text-[var(--status-error)]">
        <AlertTriangle className="h-4 w-4" />
        <p className="text-sm font-medium">{heading}</p>
      </div>
      <p className="text-xs text-[var(--text-secondary)]">{errorMessage(error)}</p>
      {isApiError(error) && error.requestId && (
        <p className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
          Request {error.requestId.slice(0, 8)}
        </p>
      )}
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function FormAlert({ message, tone = 'error' }: { message: string; tone?: 'error' | 'info' | 'warning' }) {
  if (!message) return null;
  const styles =
    tone === 'error'
      ? 'border-[var(--status-error)]/40 bg-[var(--status-error)]/10 text-[var(--status-error)]'
      : tone === 'warning'
        ? 'border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 text-[var(--status-warning)]'
        : 'border-[var(--border)] bg-[var(--surface-tertiary)] text-[var(--text-secondary)]';
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-md border px-3 py-2 text-xs ${styles}`}>
      {message}
    </div>
  );
}
