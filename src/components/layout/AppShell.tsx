import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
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
import { Drawer, DrawerClose, DrawerContent, DrawerTrigger } from '@/components/ui/Drawer';
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from '@/components/ui/Dropdown';
import { SAMPLE_ORGS } from '@/services/sampleData';
import { useToast } from '@/components/ui/Toast';

const SIDEBAR_ITEMS = [
  { label: 'Overview', to: '/app/dashboard', icon: LayoutDashboard },
  { label: 'Marketplace', to: '/app/marketplace', icon: Boxes },
  { label: 'My Inventory', to: '/app/inventory', icon: Package },
  { label: 'AI Matches', to: '/app/matches', icon: Sparkles },
  { label: 'Verification', to: '/app/verification', icon: ShieldCheck },
  { label: 'Reuse Discovery', to: '/app/alternatives', icon: Compass },
  { label: 'Logistics', to: '/app/logistics', icon: Truck },
  { label: 'Traceability', to: '/app/traceability', icon: GitBranch },
  { label: 'Impact', to: '/app/impact', icon: BarChart3 },
  { label: 'AI Assistant', to: '/app/assistant', icon: Bot },
  { label: 'Settings', to: '/app/settings', icon: Settings },
];

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const [selectedOrg, setSelectedOrg] = useState(SAMPLE_ORGS[0].id);
  const [searchQuery, setSearchQuery] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  const { toast } = useToast();

  const currentItem = SIDEBAR_ITEMS.find((item) => location.pathname.startsWith(item.to));
  const pageLabel =
    location.pathname === '/app/profile' ? 'Profile' : currentItem?.label ?? 'Workspace';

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
            <div className="hidden md:block w-56">
              <Select
                value={selectedOrg}
                onValueChange={setSelectedOrg}
                options={SAMPLE_ORGS.map((o) => ({ value: o.id, label: o.name }))}
                className="h-9 text-xs"
              />
            </div>

            <div className="relative hidden xl:block w-56">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search materials..."
                className="h-9 pl-8 text-xs"
              />
            </div>

            <IconButton
              variant="outline"
              size="sm"
              label="Notifications"
              onClick={() =>
                toast({
                  title: 'Sample Notifications',
                  description: 'No unread alerts in this demo workspace.',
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
                <DropdownItem onSelect={() => navigate('/login')}>Sign out</DropdownItem>
              </DropdownContent>
            </Dropdown>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
