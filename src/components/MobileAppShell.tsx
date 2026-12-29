import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, ChevronLeft, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { formatMoney } from '../lib/pricing';
import { MersalLogo } from './MersalLogo';

export interface MobileNavItem {
  id: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  badge?: number;
}

interface MobileAppShellProps {
  portalLabel: string;
  topCenterNode: React.ReactNode;
  topActionIcon: React.FC<{ className?: string }>;
  topActionBadge?: number;
  topActionLabel: string;
  onTopAction: () => void;
  navItems: MobileNavItem[];
  activeTab: string;
  onTabChange: (tab: string) => void;
  drawerExtras?: React.ReactNode;
  children: React.ReactNode;
}

export const MobileAppShell: React.FC<MobileAppShellProps> = ({
  portalLabel,
  topCenterNode,
  topActionIcon: TopActionIcon,
  topActionBadge = 0,
  topActionLabel,
  onTopAction,
  navItems,
  activeTab,
  onTabChange,
  drawerExtras,
  children,
}) => {
  const { profile, wallet, unreadCount, isAdmin, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    setDrawerOpen(false);
    await logout();
    navigate('/');
  };

  return (
    <div className="m-outer" dir="rtl">
      <div className="m-shell">
        {/* Sticky Topbar matching reference design */}
        <header className="sticky top-0 z-40 flex items-center justify-between gap-2 px-3.5 py-2.5 m-surface border-b">
          <button
            onClick={() => setDrawerOpen(true)}
            className="w-10 h-10 rounded-xl m-surface-2 border flex items-center justify-center shrink-0 hover:opacity-90"
            aria-label="القائمة"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex-1 min-w-0">{topCenterNode}</div>

          <Link to="/" className="shrink-0" title="مِرسال">
            <MersalLogo className="w-10 h-10 rounded-xl border-[1.5px] border-[#D4AF37]" />
          </Link>

          <button
            onClick={onTopAction}
            className="relative w-10 h-10 rounded-xl m-surface-2 border flex items-center justify-center shrink-0 hover:opacity-90"
            aria-label={topActionLabel}
          >
            {topActionBadge > 0 && (
              <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D4AF37] text-[#0B192C] text-[10px] font-black flex items-center justify-center tabular-nums">
                {topActionBadge}
              </span>
            )}
            <TopActionIcon className="w-4.5 h-4.5" />
          </button>
        </header>

        {/* Slide-out Side Drawer */}
        {drawerOpen && (
          <div
            className="fixed inset-0 z-50 bg-[#07101D]/65 backdrop-blur-xs flex justify-start"
            onClick={(e) => e.target === e.currentTarget && setDrawerOpen(false)}
          >
            <aside className="w-[82%] max-w-[340px] h-full m-surface flex flex-col shadow-2xl overflow-y-auto">
              <div className="bg-gradient-to-l from-[#0B192C] to-[#1B375E] text-white px-5 py-6 border-b-2 border-[#D4AF37] flex items-center gap-3 relative">
                <button
                  onClick={() => setDrawerOpen(false)}
                  className="absolute top-3 left-3 text-slate-300 hover:text-white p-1"
                  aria-label="إغلاق"
                >
                  <X className="w-5 h-5" />
                </button>
                <MersalLogo className="w-13 h-13 rounded-2xl border-[1.5px] border-[#D4AF37] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold text-[#F5DE8A]">{portalLabel}</p>
                  <p className="text-base font-black truncate">{profile?.fullName || 'مستخدم مِرسال'}</p>
                  <p className="text-[11px] text-slate-300 font-mono truncate" dir="ltr">
                    {profile?.phone || profile?.email}
                  </p>
                </div>
              </div>

              <div className="flex-1 divide-y divide-[var(--m-border)] text-sm font-extrabold">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onTabChange(item.id);
                        setDrawerOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-4.5 py-3.5 hover:bg-[var(--m-surface-2)] transition-colors"
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4 text-[#D4AF37]" />
                        {item.label}
                      </span>
                      <span className="text-xs m-muted flex items-center gap-1 tabular-nums">
                        {item.id === 'wallet' && wallet ? formatMoney(wallet.balance) : ''}
                        <ChevronLeft className="w-4 h-4" />
                      </span>
                    </button>
                  );
                })}

                {drawerExtras && <div onClick={() => setDrawerOpen(false)}>{drawerExtras}</div>}

                <Link
                  to="/notifications"
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center justify-between px-4.5 py-3.5 hover:bg-[var(--m-surface-2)]"
                >
                  <span className="flex items-center gap-3">
                    <Bell className="w-4 h-4 text-[#D4AF37]" />
                    الإشعارات والتنبيهات
                  </span>
                  <span className="text-xs m-muted tabular-nums">{unreadCount > 0 ? unreadCount : ''}</span>
                </Link>

                <button
                  onClick={toggleTheme}
                  className="w-full flex items-center justify-between px-4.5 py-3.5 hover:bg-[var(--m-surface-2)]"
                >
                  <span className="flex items-center gap-3">
                    {theme === 'dark' ? <Sun className="w-4 h-4 text-[#D4AF37]" /> : <Moon className="w-4 h-4 text-[#0B192C]" />}
                    المظهر ({theme === 'dark' ? 'داكن' : 'فاتح'})
                  </span>
                  <span className="text-xs m-muted">تبديل</span>
                </button>

                <div className="px-4.5 py-3.5 space-y-2">
                  <p className="text-[11px] font-bold m-muted">الانتقال بين التطبيقات المستقلة</p>
                  <div className="grid grid-cols-3 gap-2 text-xs font-extrabold">
                    <Link to="/citizen" onClick={() => setDrawerOpen(false)} className="text-center py-2 rounded-xl m-surface-2 border">المواطن</Link>
                    <Link to="/captain" onClick={() => setDrawerOpen(false)} className="text-center py-2 rounded-xl m-surface-2 border">الكابتن</Link>
                    <Link to="/business" onClick={() => setDrawerOpen(false)} className="text-center py-2 rounded-xl m-surface-2 border">المطعم</Link>
                  </div>
                  {isAdmin && (
                    <Link
                      to="/admin"
                      onClick={() => setDrawerOpen(false)}
                      className="block text-center py-2.5 rounded-xl bg-[#FDF6E2] dark:bg-[#D4AF37]/20 text-[#0B192C] dark:text-[#F5DE8A] border border-[#D4AF37]/50 text-xs font-black"
                    >
                      لوحة الإدارة المركزية
                    </Link>
                  )}
                </div>

                <button
                  onClick={handleLogout}
                  className="w-full flex items-center justify-between px-4.5 py-3.5 text-rose-500 hover:bg-rose-500/10"
                >
                  <span className="flex items-center gap-3">
                    <LogOut className="w-4 h-4" />
                    تسجيل الخروج
                  </span>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Scrollable Screen */}
        <main className="flex-1 flex flex-col gap-3.5 px-3.5 pt-3.5 pb-24">
          {children}
        </main>

        {/* Fixed 4-Tab Bottom Navigation */}
        <nav
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[500px] m-surface border-t grid px-1.5 pt-2 pb-[calc(8px+env(safe-area-inset-bottom))] z-40"
          style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onTabChange(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-extrabold transition-colors ${
                  active ? 'text-[#0B192C] dark:text-[#D4AF37]' : 'm-muted'
                }`}
              >
                <span className="relative">
                  <Icon className="w-5 h-5" />
                  {!!item.badge && item.badge > 0 && (
                    <span className="absolute -top-1.5 -left-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#D4AF37] text-[#0B192C] text-[9px] font-black flex items-center justify-center tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </span>
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};
