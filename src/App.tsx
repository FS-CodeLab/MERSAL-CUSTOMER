import React, { useEffect } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineBanner } from './components/OfflineBanner';
import { LandingPage } from './pages/LandingPage';
import { PortalAuthPage, PortalKind } from './pages/PortalAuthPage';
import { SupabasePortalDashboard } from './pages/SupabasePortalDashboard';
import { NotFoundPage, PrivacyPage, TermsPage } from './pages/LegalPages';
import { PERMISSION_DENIED_MESSAGE } from './lib/permissions';
import { PortalNotificationsPage, PortalSupportPage } from './pages/PortalServicesPage';
import { AdminPayoutSettingsPage } from './pages/AdminPayoutSettingsPage';
import { ForceUpdateGate } from './components/ForceUpdateGate';

const MANIFEST_BY_PREFIX: Array<{ prefix: string; manifest: string; theme: string }> = [
  { prefix: '/customer', manifest: '/manifests/customer.webmanifest', theme: '#FF7900' },
  { prefix: '/citizen', manifest: '/manifests/customer.webmanifest', theme: '#FF7900' },
  { prefix: '/captain', manifest: '/manifests/captain.webmanifest', theme: '#10264B' },
  { prefix: '/merchant', manifest: '/manifests/merchant.webmanifest', theme: '#E96700' },
  { prefix: '/business', manifest: '/manifests/merchant.webmanifest', theme: '#E96700' },
  { prefix: '/admin', manifest: '/manifests/admin.webmanifest', theme: '#081122' },
];

const PortalManifestSync: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    const match = MANIFEST_BY_PREFIX.find((m) => pathname.startsWith(m.prefix));
    const manifestHref = match?.manifest || '/manifest.webmanifest';
    const themeColor = match?.theme || '#0B162C';
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'manifest';
      document.head.appendChild(link);
    }
    if (link.getAttribute('href') !== manifestHref) {
      link.setAttribute('href', manifestHref);
    }
    const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', themeColor);
  }, [pathname]);
  return null;
};

const RequireAuth: React.FC<{ children: React.ReactNode; redirectTo?: string }> = ({
  children,
  redirectTo = '/login',
}) => {
  const { user, authReady } = useAuth();
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#081122] text-[#FAF8F3] flex items-center justify-center" dir="rtl">
        <p className="text-sm text-[#DFC27E]">جارٍ التحقق من الجلسة...</p>
      </div>
    );
  }
  if (!user) return <Navigate to={redirectTo} replace />;
  return <>{children}</>;
};

const RequirePortalRole: React.FC<{
  portal: PortalKind;
  children: React.ReactNode;
}> = ({ portal, children }) => {
  const { user, profile, isAdmin, authReady, roles } = useAuth();

  const loginPath =
    portal === 'customer'
      ? '/customer/login'
      : portal === 'captain'
        ? '/captain/login'
        : portal === 'merchant'
          ? '/merchant/login'
          : '/admin/login';

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#081122] text-[#FAF8F3] flex items-center justify-center" dir="rtl">
        <p className="text-sm text-[#DFC27E]">جارٍ التحقق من الصلاحيات...</p>
      </div>
    );
  }
  if (!user) return <Navigate to={loginPath} replace />;

  // Strict server-sourced role isolation (never trust localStorage)
  const expectedRole = portal === 'customer' ? 'citizen' : portal;
  const roleAllowed = portal === 'admin' ? isAdmin : roles.includes(expectedRole as any) || profile?.role === expectedRole;
  if (!roleAllowed) {
    return (
      <div className="min-h-screen bg-[#081122] text-[#FAF8F3] flex items-center justify-center p-6" dir="rtl">
        <div className="max-w-md w-full rounded-3xl border border-[#D4AF37]/35 bg-[#102038] p-6 text-center space-y-4">
          <ShieldAlert className="w-12 h-12 text-rose-400 mx-auto" />
          <h1 className="text-lg font-black">وصول غير مصرح</h1>
          <p className="text-xs text-slate-300 leading-relaxed">{PERMISSION_DENIED_MESSAGE}</p>
          <Link
            to={profile?.role === 'captain' ? '/captain/dashboard' : profile?.role === 'merchant' ? '/merchant/dashboard' : '/customer/dashboard'}
            className="inline-block px-5 py-2.5 rounded-xl gold-btn text-xs font-black"
          >
            العودة لبوابتك
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default function App() {
  const deployedPortal = import.meta.env.VITE_PORTAL_TARGET as PortalKind | undefined;
  if (deployedPortal) {
    const loginPath = `/${deployedPortal}/login`;
    const dashboardPath = `/${deployedPortal}/dashboard`;
    return (
      <ErrorBoundary>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <BrowserRouter>
                <PortalManifestSync />
                <ForceUpdateGate />
                <Routes>
                  <Route path="/" element={<Navigate to={loginPath} replace />} />
                  <Route path={loginPath} element={<PortalAuthPage portal={deployedPortal} mode="login" />} />
                  {deployedPortal !== 'admin' && <Route path={`/${deployedPortal}/register`} element={<PortalAuthPage portal={deployedPortal} mode="register" />} />}
                  <Route path={dashboardPath} element={<RequirePortalRole portal={deployedPortal}><SupabasePortalDashboard portal={deployedPortal} /></RequirePortalRole>} />
                  {deployedPortal === 'admin' && <Route path="/admin/payout-settings" element={<RequirePortalRole portal="admin"><AdminPayoutSettingsPage /></RequirePortalRole>} />}
                  <Route path="/notifications" element={<RequireAuth redirectTo={loginPath}><PortalNotificationsPage /></RequireAuth>} />
                  <Route path="/support" element={<RequireAuth redirectTo={loginPath}><PortalSupportPage /></RequireAuth>} />
                  <Route path="/privacy" element={<PrivacyPage />} />
                  <Route path="/terms" element={<TermsPage />} />
                  <Route path="*" element={<Navigate to={dashboardPath} replace />} />
                </Routes>
                <OfflineBanner />
              </BrowserRouter>
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </ErrorBoundary>
    );
  }
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <PortalManifestSync />
              <ForceUpdateGate />
              <Routes>
                <Route path="/" element={<LandingPage />} />

                {/* All authentication is handled by Supabase phone/password. */}
                <Route path="/login" element={<Navigate to="/customer/login" replace />} />
                <Route path="/register" element={<Navigate to="/customer/register" replace />} />

                {/* V13 Isolated Customer Portal */}
                <Route path="/customer/login" element={<PortalAuthPage portal="customer" mode="login" />} />
                <Route path="/customer/register" element={<PortalAuthPage portal="customer" mode="register" />} />
                <Route
                  path="/customer/dashboard"
                  element={
                    <RequirePortalRole portal="customer">
                      <SupabasePortalDashboard portal="customer" />
                    </RequirePortalRole>
                  }
                />
                <Route
                  path="/citizen"
                  element={
                    <RequirePortalRole portal="customer">
                      <SupabasePortalDashboard portal="customer" />
                    </RequirePortalRole>
                  }
                />
                <Route path="/customer" element={<Navigate to="/customer/dashboard" replace />} />

                {/* V13 Isolated Captain Portal */}
                <Route path="/captain/login" element={<PortalAuthPage portal="captain" mode="login" />} />
                <Route path="/captain/register" element={<PortalAuthPage portal="captain" mode="register" />} />
                <Route
                  path="/captain/dashboard"
                  element={
                    <RequirePortalRole portal="captain">
                      <SupabasePortalDashboard portal="captain" />
                    </RequirePortalRole>
                  }
                />
                <Route
                  path="/captain"
                  element={
                    <RequirePortalRole portal="captain">
                      <SupabasePortalDashboard portal="captain" />
                    </RequirePortalRole>
                  }
                />

                {/* V13 Isolated Merchant Portal */}
                <Route path="/merchant/login" element={<PortalAuthPage portal="merchant" mode="login" />} />
                <Route path="/merchant/register" element={<PortalAuthPage portal="merchant" mode="register" />} />
                <Route
                  path="/merchant/dashboard"
                  element={
                    <RequirePortalRole portal="merchant">
                      <SupabasePortalDashboard portal="merchant" />
                    </RequirePortalRole>
                  }
                />
                <Route
                  path="/business"
                  element={
                    <RequirePortalRole portal="merchant">
                      <SupabasePortalDashboard portal="merchant" />
                    </RequirePortalRole>
                  }
                />
                <Route path="/merchant" element={<Navigate to="/merchant/dashboard" replace />} />

                {/* V13 Isolated Admin Portal (NO public registration!) */}
                <Route path="/admin/login" element={<PortalAuthPage portal="admin" mode="login" />} />
                <Route path="/admin/payout-settings" element={<RequirePortalRole portal="admin"><AdminPayoutSettingsPage /></RequirePortalRole>} />
                <Route
                  path="/admin/dashboard"
                  element={
                    <RequirePortalRole portal="admin">
                      <SupabasePortalDashboard portal="admin" />
                    </RequirePortalRole>
                  }
                />
                <Route
                  path="/admin"
                  element={
                    <RequirePortalRole portal="admin">
                      <SupabasePortalDashboard portal="admin" />
                    </RequirePortalRole>
                  }
                />

                <Route path="/notifications" element={<RequireAuth redirectTo="/customer/login"><PortalNotificationsPage /></RequireAuth>} />
                <Route path="/support" element={<RequireAuth redirectTo="/customer/login"><PortalSupportPage /></RequireAuth>} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="/terms" element={<TermsPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
              <OfflineBanner />
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
