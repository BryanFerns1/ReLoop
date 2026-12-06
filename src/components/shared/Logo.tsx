import { cn } from '@/lib/utils';
import reloopLogo from '@/assets/reloop-logo.png';

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn('inline-flex items-center select-none', className)}>
      <img
        src={reloopLogo}
        alt="ReLoop Belagavi"
        className="h-8 w-auto object-contain"
      />
    </div>
  );
}
