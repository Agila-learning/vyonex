import React, { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Award,
  BadgeCheck,
  Bell,
  Briefcase,
  Building2,
  CreditCard,
  Inbox,
  Languages,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Moon,
  Percent,
  Settings,
  Shield,
  Sun,
  Users,
  Video,
  X,
} from 'lucide-react';
import { VYONEX_BRAND } from '@vyonex/design-tokens';
import { getInitials } from '@vyonex/shared-utils';
import ficLogo from '../../assets/fic-vyonex-logo.png';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { Badge } from '../ui';

const NAV_ITEMS: Array<{
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
  badge?: string;
}> = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/users', label: 'User Management', icon: Users },
  { to: '/role-verifications', label: 'Role Verifications', icon: BadgeCheck },
  { to: '/roles', label: 'Role & RBAC', icon: Shield },
  { to: '/videos', label: 'Content Moderation', icon: Video },
  { to: '/translations', label: 'Translations', icon: Languages },
  { to: '/projects', label: 'Projects', icon: Briefcase },
  { to: '/project-commissions', label: 'Project Commissions', icon: Percent },
  { to: '/leads', label: 'Leads & CRM', icon: Inbox },
  { to: '/sponsorships', label: 'Sponsorships', icon: Megaphone },
  { to: '/messages', label: 'Messaging Safety', icon: MessageSquare },
  { to: '/subscriptions', label: 'Subscriptions', icon: CreditCard },
  { to: '/rewards', label: 'Rewards', icon: Award },
  { to: '/platform-setup', label: 'India & Categories', icon: Building2 },
  { to: '/settings', label: 'Settings & Audit', icon: Settings },
];

export const AdminLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const activeNav = NAV_ITEMS.find((item) =>
    item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
  );

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen bg-[#F5F7FC] text-[#172033] dark:bg-[#0B1220] dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#14213D]/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-68 flex-col bg-[#14213D] text-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <div className="flex items-center gap-2.5">
            <img
              src={ficLogo}
              alt="FIC VYONEX"
              className="h-9 w-9 rounded-xl bg-white object-contain p-0.5 shadow"
            />
            <div>
              <p className="text-sm font-bold tracking-wide">{VYONEX_BRAND.name}</p>
              <p className="text-[10px] font-medium uppercase tracking-wider text-[#35C9D0]">
                Super Admin
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1 text-slate-300 hover:bg-white/10 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#356DF3] text-white shadow-sm'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.badge && (
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="rounded-xl bg-white/5 p-3">
            <p className="text-xs font-semibold text-white">Control Centre</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
              {VYONEX_BRAND.tagline}
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Navigation */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[#E5EAF3] bg-white/95 px-4 backdrop-blur dark:border-slate-800 dark:bg-[#111A2E]/95 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl border border-[#E5EAF3] p-2 text-[#64748B] hover:bg-[#F5F7FC] dark:border-slate-700 dark:text-slate-300 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#64748B] dark:text-slate-400">
                <span>Control Centre</span>
                <span>/</span>
                <span className="font-semibold text-[#356DF3]">
                  {activeNav?.label ?? 'Dashboard'}
                </span>
              </nav>
              <h1 className="font-heading text-sm font-bold text-[#172033] dark:text-slate-100">
                {activeNav?.label ?? 'Platform Control Centre'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-xl border border-[#E5EAF3] p-2 text-[#64748B] hover:bg-[#F5F7FC] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            {/* Notification Area */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowNotifications((v) => !v);
                  setShowProfileMenu(false);
                }}
                className="relative rounded-xl border border-[#E5EAF3] p-2 text-[#64748B] hover:bg-[#F5F7FC] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#35C9D0]" />
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-[#E5EAF3] bg-white p-4 shadow-xl dark:border-slate-700 dark:bg-[#111A2E]">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-heading text-sm font-bold">System Telemetry</span>
                    <Badge variant="cyan" dot>Live</Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-[#64748B] dark:text-slate-400">
                    All moderation queues (Videos, Projects, Sponsorships, Subscriptions, Rewards)
                    and Audit Events are live. Open Settings & Audit for security logs and operational telemetry.
                  </p>
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowProfileMenu((v) => !v);
                  setShowNotifications(false);
                }}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 py-1.5 pl-2 pr-3 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#14213D] text-xs font-bold text-white">
                  {getInitials(user?.fullName ?? 'SA')}
                </div>
                <div className="hidden text-left sm:block">
                  <p className="text-xs font-semibold leading-none">
                    {user?.fullName ?? 'Super Admin'}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                    SUPER_ADMIN
                  </p>
                </div>
              </button>

              {showProfileMenu && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-[#111A2E]">
                  <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                    <p className="truncate text-xs font-semibold">{user?.email}</p>
                    <p className="text-[11px] text-[#356DF3]">Admin Session Scope</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      navigate('/settings');
                    }}
                    className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Settings & Audit Logs
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
