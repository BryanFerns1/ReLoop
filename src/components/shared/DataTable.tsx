import * as React from 'react';
import { cn } from '@/lib/utils';

export interface DataTableColumn<T> {
  key: keyof T | string;
  header: string;
  render?: (row: T) => React.ReactNode;
  className?: string;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  keyExtractor: (row: T, index: number) => string;
  className?: string;
}

export function DataTable<T>({ columns, data, keyExtractor, className }: DataTableProps<T>) {
  return (
    <div className={cn('w-full overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]', className)}>
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-[var(--border)] bg-[var(--table-header-bg)]">
            {columns.map((col) => (
              <th
                key={String(col.key)}
                className={cn(
                  'px-4 py-3 font-mono-tech text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-secondary)]',
                  col.className
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)]">
          {data.map((row, idx) => (
            <tr
              key={keyExtractor(row, idx)}
              className="transition-colors hover:bg-[var(--table-row-hover)]"
            >
              {columns.map((col) => (
                <td key={String(col.key)} className={cn('px-4 py-3 text-[var(--text-primary)]', col.className)}>
                  {col.render
                    ? col.render(row)
                    : String((row as Record<string, unknown>)[String(col.key)] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
