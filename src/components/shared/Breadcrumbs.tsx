import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export function Breadcrumbs({ items, className }: { items: BreadcrumbItem[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={cn('flex items-center gap-1.5 text-xs text-[var(--text-secondary)]', className)}>
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={item.label} className="inline-flex items-center gap-1.5">
            {idx > 0 && <ChevronRight className="h-3.5 w-3.5 opacity-60" />}
            {item.href && !isLast ? (
              <a href={item.href} className="hover:text-[var(--text-primary)] transition-colors">
                {item.label}
              </a>
            ) : (
              <span className={cn(isLast && 'font-medium text-[var(--text-primary)]')}>{item.label}</span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
