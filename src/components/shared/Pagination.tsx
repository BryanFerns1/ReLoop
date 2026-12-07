import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export function Pagination({
  page,
  pages,
  total,
  hasNext,
  onPageChange,
  itemLabel = 'records',
}: {
  page: number;
  pages: number;
  total: number;
  hasNext: boolean;
  onPageChange: (page: number) => void;
  itemLabel?: string;
}) {
  if (total === 0) return null;
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
        Page {page} of {Math.max(pages, 1)} · {total} {itemLabel}
      </p>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Previous
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!hasNext}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
