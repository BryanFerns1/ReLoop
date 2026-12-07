export * from './api.generated';

/** Paginated collection shape returned by the API (`Page[T]`). */
export interface Page<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
  pages: number;
  has_next: boolean;
}

export interface PageQuery {
  page?: number;
  page_size?: number;
  sort?: string;
}

export const UNITS = [
  { value: 'mt', label: 'Metric tonnes (mt)' },
  { value: 'kg', label: 'Kilograms (kg)' },
  { value: 't', label: 'Tonnes (t)' },
  { value: 'l', label: 'Litres (l)' },
  { value: 'm3', label: 'Cubic metres (m3)' },
  { value: 'pcs', label: 'Pieces (pcs)' },
] as const;

export const MEMBER_ROLES = ['owner', 'admin', 'member', 'viewer'] as const;

export const REQUIREMENT_STATUSES = ['open', 'paused', 'closed', 'fulfilled'] as const;
