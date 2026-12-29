import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from './PWAInstallButton';

export interface PortalNavItem {
  id: string;
  label: string;
  icon: React.FC<{ className?: string }>;
}

interface PortalShellProps {
  portalTitle: string;
  navItems: PortalNavItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  children: React.ReactNode;
  headerAction?: React.ReactNode;
}

export const PortalShell: React.FC<PortalShellProps> = ({
  portalTitle,
  navItems,
  activeTab,
  onTabChange,
  children,
  headerAction,
}) => {
  const { profile, unreadCount, logout, isAdmin } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col">
      <div className="px-5 py-6 border-b border-white/8">
        <Link to="/" className="font-display text-xl font-extrabold tracking-tight gold-gradient-text whitespace-nowrap">
          مِرسال
        </Link>
        <p className="mt-1 text-xs text-slate-400">{portalTitle}</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onTabChange(item.id);
                setDrawerOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#C8A252]/16 text-[#F2DDA6] border border-[#C8A252]/30'
                  : 'text-slate-300 hover:text-[#FAF8F3] hover:bg-white/5 border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/8 space-y-2">
        <div className="px-3 py-2 text-xs text-slate-400 space-y-1">
          <p className="text-sm font-semibold text-[#FAF8F3] truncate">{profile?.fullName || 'مستخدم مِرسال'}</p>
          <p className="truncate font-mono text-[11px]">{profile?.email}</p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 px-1 text-[11px]">
          <Link to="/citizen" className="text-center py-1.5 rounded-lg bg-white/5 text-slate-300 hover:bg-white/10">المواطن</Link>
          <Link to="/captain" className="text-center py-1.5 rounded-lg bg-white/5 text-slate-300 hover:bg-white/10">الكابتن</Link>
          <Link to="/business" className="text-center py-1.5 rounded-lg bg-white/5 text-slate-300 hover:bg-white/10">التاجر</Link>
          {isAdmin && (
            <Link to="/admin" className="text-center py-1.5 rounded-lg bg-[#C8A252]/15 text-[#EED9A4] hover:bg-[#C8A252]/25">الإدارة</Link>
          )}
        </div>

        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs text-rose-300 hover:bg-rose-500/10 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          تسجيل الخروج
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#081122] text-[#FAF8F3] flex" dir="rtl">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-l border-white/8 bg-[#0B162C]">
        <div className="sticky top-0 h-screen">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/65 backdrop-blur-xs" onClick={() => setDrawerOpen(false)} />
          <aside className="relative w-64 max-w-[82vw] h-full bg-[#0B162C] border-l border-white/10 z-10">
            <button
              onClick={() => setDrawerOpen(false)}
              className="absolute top-4 left-4 p-1.5 text-slate-400 hover:text-white"
              aria-label="إغلاق القائمة"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 border-b border-white/8 bg-[#081122]/85 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:bg-white/5"
              aria-label="فتح القائمة"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 whitespace-nowrap">{portalTitle}</span>
              <span className="text-slate-600">/</span>
              <span className="font-semibold text-[#FAF8F3] truncate">
                {navItems.find((n) => n.id === activeTab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton className="hidden sm:inline-flex" />
            <Link
              to="/notifications"
              className="relative p-2 rounded-lg border border-white/10 text-slate-300 hover:text-[#FAF8F3] hover:bg-white/5 transition-colors"
              aria-label="الإشعارات"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#C8A252] text-[#070E1C] text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </Link>
            {headerAction}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
