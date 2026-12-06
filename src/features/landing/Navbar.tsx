import { useEffect, useState } from 'react';
import { Menu } from 'lucide-react';
import { Logo } from '@/components/shared/Logo';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Drawer, DrawerContent, DrawerTrigger, DrawerClose } from '@/components/ui/Drawer';

interface NavbarProps {
  onOpenSignIn: () => void;
  onOpenJoin: () => void;
}

const NAV_LINKS = [
  { label: 'Platform', href: '#platform' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Intelligence', href: '#intelligence' },
  { label: 'Impact', href: '#impact' },
  { label: 'About', href: '#about' },
];

export function Navbar({ onOpenSignIn, onOpenJoin }: NavbarProps) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (max <= 0) {
        setProgress(0);
        return;
      }
      setProgress(Math.min(100, Math.max(0, (window.scrollY / max) * 100)));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className="fixed top-0 left-0 right-0 z-40 liquid-glass rounded-none border-x-0 border-t-0 transition-colors">
      <div className="mx-auto grid h-20 max-w-7xl grid-cols-3 items-center px-4 sm:px-8">
        {/* Left: Nav links on desktop, Menu button on mobile */}
        <div className="flex items-center justify-start">
          <nav aria-label="Primary" className="hidden items-center gap-6 lg:flex">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-sm font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="lg:hidden">
            <Drawer>
              <DrawerTrigger asChild>
                <IconButton variant="outline" size="sm" label="Open navigation menu">
                  <Menu className="h-4 w-4" />
                </IconButton>
              </DrawerTrigger>
              <DrawerContent title="Navigation">
                <div className="flex flex-col gap-2">
                  {NAV_LINKS.map((link) => (
                    <DrawerClose asChild key={link.href}>
                      <a
                        href={link.href}
                        className="rounded-md px-3 py-2.5 text-base font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]"
                      >
                        {link.label}
                      </a>
                    </DrawerClose>
                  ))}
                  <div className="mt-6 flex flex-col gap-2.5 border-t border-[var(--border)] pt-6">
                    <DrawerClose asChild>
                      <Button variant="outline" onClick={onOpenSignIn}>
                        Sign in
                      </Button>
                    </DrawerClose>
                    <DrawerClose asChild>
                      <Button variant="primary" onClick={onOpenJoin}>
                        Join the Network
                      </Button>
                    </DrawerClose>
                  </div>
                </div>
              </DrawerContent>
            </Drawer>
          </div>
        </div>

        {/* Center: Larger Logo */}
        <div className="flex items-center justify-center">
          <a
            href="#top"
            className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)] rounded-sm"
          >
            <Logo className="[&_img]:h-10 sm:[&_img]:h-12" />
          </a>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center justify-end gap-2.5">
          <ThemeToggle />
          <div className="hidden items-center gap-2.5 lg:flex">
            <Button variant="ghost" size="sm" onClick={onOpenSignIn}>
              Sign in
            </Button>
            <Button variant="primary" size="sm" onClick={onOpenJoin}>
              Join the Network
            </Button>
          </div>
        </div>
      </div>

      {/* Scroll progress indicator */}
      <div className="h-[2px] w-full bg-transparent" aria-hidden="true">
        <div
          className="h-full bg-[var(--accent)] transition-[width] duration-75"
          style={{ width: `${progress}%` }}
        />
      </div>
    </header>
  );
}
