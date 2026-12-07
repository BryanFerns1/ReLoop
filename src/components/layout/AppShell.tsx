import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Bot,
  Boxes,
  ChevronLeft,
  ChevronRight,
  Compass,
  GitBranch,
  LayoutDashboard,
  Menu,
  Package,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Truck,
  User,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/shared/Logo';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { Breadcrumbs } from '@/components/shared/Breadcrumbs';
import { IconButton } from '@/components/ui/IconButton';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Drawer, DrawerClose, DrawerContent, DrawerTrigger } from '@/components/ui/Drawer';
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from '@/components/ui/Dropdown';
import { useToast } from '@/components/ui/Toast';
import { useWorkspace } from '@/hooks/useWorkspace';
import { signOut } from '@/services/authApi';
import { useSessionStore } from '@/services/session';

const SIDEBAR_ITEMS = [
  { label: 'Overview', to: '/app/dashboard', icon: LayoutDashboard },
  { label: 'Marketplace', to: '/app/marketplace', icon: Boxes },
  { label: 'My Inventory', to: '/app/inventory', icon: Package },
  { label: 'AI Matches', to: '/app/matches', icon: Sparkles },
  { label: 'Verification', to: '/app/verification', icon: ShieldCheck },
  { label: 'Reuse Discovery', to: '/app/alternatives', icon: Compass },
  { label: 'Exchanges', to: '/app/exchanges', icon: ArrowLeftRight },
  { label: 'Logistics', to: '/app/logistics', icon: Truck },
  { label: 'Traceability', to: '/app/traceability', icon: GitBranch },
  { label: 'Impact', to: '/app/impact', icon: BarChart3 },
  { label: 'AI Assistant', to: '/app/assistant', icon: Bot },
  { label: 'Settings', to: '/app/settings', icon: Settings },
];

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { me, organisations, activeOrganisation, role, canManage } = useWorkspace();
  const setActiveOrganisationId = useSessionStore((state) => state.setActiveOrganisationId);

  const currentItem = SIDEBAR_ITEMS.find((item) => location.pathname.startsWith(item.to));
  const pageLabel =
    location.pathname === '/app/profile' ? 'Profile' : currentItem?.label ?? 'Workspace';

  const switchOrganisation = (organisationId: string) => {
    setActiveOrganisationId(organisationId);
    queryClient.clear();
    void queryClient.invalidateQueries({ queryKey: ['me'] });
  };

  const handleSignOut = async () => {
    await signOut();
    queryClient.clear();
    navigate('/login', { replace: true });
  };

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const query = searchQuery.trim();
    navigate(query ? `/app/marketplace?q=${encodeURIComponent(query)}` : '/app/marketplace');
  };

  return (
    <div className="flex min-h-screen bg-[var(--background)] text-[var(--text-primary)]">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col border-r border-[var(--border)] bg-[var(--surface)] transition-[width] duration-200',
          collapsed ? 'w-[72px]' : 'w-64'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-[var(--border)] px-4">
          {!collapsed && <Logo />}
          <IconButton
            variant="ghost"
            size="sm"
            label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed((c) => !c)}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </IconButton>
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 space-y-1 p-3 overflow-y-auto">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]',
                    collapsed && 'justify-center px-2'
                  )
                }
                title={collapsed ? item.label : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span>{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface)]/90 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            {/* Mobile Drawer */}
            <div className="lg:hidden">
              <Drawer>
                <DrawerTrigger asChild>
                  <IconButton variant="outline" size="sm" label="Open workspace menu">
                    <Menu className="h-4 w-4" />
                  </IconButton>
                </DrawerTrigger>
                <DrawerContent title="ReLoop Workspace" side="left">
                  <nav className="space-y-1">
                    {SIDEBAR_ITEMS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <DrawerClose asChild key={item.to}>
                          <NavLink
                            to={item.to}
                            className={({ isActive }) =>
                              cn(
                                'flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium',
                                isActive
                                  ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]'
                              )
                            }
                          >
                            <Icon className="h-4 w-4" />
                            <span>{item.label}</span>
                          </NavLink>
                        </DrawerClose>
                      );
                    })}
                  </nav>
                </DrawerContent>
              </Drawer>
            </div>

            <Breadcrumbs
              items={[
                { label: 'ReLoop', href: '/app/dashboard' },
                { label: pageLabel },
              ]}
            />
          </div>

          <div className="flex items-center gap-2.5">
            {organisations.length > 0 && (
              <div className="hidden md:block w-56">
                <Select
                  value={activeOrganisation?.id}
                  onValueChange={switchOrganisation}
                  options={organisations.map((org) => ({ value: org.id, label: org.name }))}
                  className="h-9 text-xs"
                />
              </div>
            )}

            <form onSubmit={submitSearch} className="relative hidden xl:block w-56">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search materials..."
                className="h-9 pl-8 text-xs"
                aria-label="Search marketplace"
              />
            </form>

            <IconButton
              variant="outline"
              size="sm"
              label="Notifications"
              onClick={() =>
                toast({
                  title: 'Notifications',
                  description: 'In-app notifications are not enabled yet. Audit history is on Settings.',
                })
              }
            >
              <Bell className="h-4 w-4" />
            </IconButton>

            <ThemeToggle />

            <Dropdown>
              <DropdownTrigger asChild>
                <IconButton variant="outline" size="sm" label="Profile menu">
                  <User className="h-4 w-4" />
                </IconButton>
              </DropdownTrigger>
              <DropdownContent>
                <DropdownItem onSelect={() => navigate('/app/profile')}>Profile</DropdownItem>
                <DropdownItem onSelect={() => navigate('/app/settings')}>Settings</DropdownItem>
                <DropdownItem onSelect={() => navigate('/')}>Landing Page</DropdownItem>
                <DropdownItem onSelect={() => void handleSignOut()}>Sign out</DropdownItem>
              </DropdownContent>
            </Dropdown>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl space-y-4">
            {organisations.length === 0 && (
              <div className="flex flex-col gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-tertiary)] p-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-[var(--text-secondary)]">
                  Your account is not part of an organisation yet, so workspace data is unavailable.
                </p>
                <Button size="sm" variant="primary" onClick={() => navigate('/onboarding')}>
                  Create organisation
                </Button>
              </div>
            )}

            {activeOrganisation && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                <Badge variant="outline">{activeOrganisation.org_role}</Badge>
                <Badge variant={activeOrganisation.verification_status === 'verified' ? 'accent' : 'outline'}>
                  {activeOrganisation.verification_status}
                </Badge>
                {role && <span>Your role: {role}</span>}
                {!canManage && <span>· Read-only actions are limited by your role</span>}
                {me.data && <span className="ml-auto hidden sm:inline">{me.data.user.email}</span>}
              </div>
            )}

            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
