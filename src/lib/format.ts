import { ApiError } from '@/services/http';

const UNIT_LABELS: Record<string, string> = {
  kg: 'kg',
  mt: 'MT',
  t: 't',
  l: 'L',
  m3: 'm³',
  pcs: 'pcs',
};

export function unitLabel(unit?: string | null): string {
  if (!unit) return '';
  return UNIT_LABELS[unit] ?? unit;
}

/** Trim trailing zeros from an API decimal string without losing precision. */
export function formatQuantity(value?: string | number | null, unit?: string | null): string {
  if (value === null || value === undefined || value === '') return '—';
  const text = String(value);
  const trimmed = text.includes('.') ? text.replace(/\.?0+$/, '') : text;
  return unit ? `${trimmed} ${unitLabel(unit)}` : trimmed;
}

export function titleCase(value?: string | null): string {
  if (!value) return '—';
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function relativeTime(value?: string | null): string {
  if (!value) return '—';
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return value;
  const seconds = Math.round((then - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ];
  for (const [unit, secondsInUnit] of units) {
    if (Math.abs(seconds) >= secondsInUnit) {
      return formatter.format(Math.round(seconds / secondsInUnit), unit);
    }
  }
  return formatter.format(seconds, 'second');
}

/** A safe, user-facing message for any API or network failure. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'AI_BUDGET_EXHAUSTED') {
      return 'The organisation has used its daily AI allowance. Metrics and records are still available.';
    }
    if (error.code === 'token_expired' || error.code === 'invalid_token') {
      return 'Your session has expired. Please sign in again.';
    }
    if (error.code === 'storage_not_configured') {
      return 'Document storage is not enabled in this environment.';
    }
    if (error.details.length > 0) {
      const fields = error.details
        .filter((detail) => detail.field && detail.reason)
        .map((detail) => `${detail.field?.replace(/_/g, ' ')}: ${detail.reason}`);
      if (fields.length) return `${error.message} ${fields.join('; ')}`;
    }
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

/** Map API validation details onto react-hook-form fields. */
export function fieldErrorsFrom(error: unknown): Record<string, string> {
  if (error instanceof ApiError) return error.fieldErrors;
  return {};
}
