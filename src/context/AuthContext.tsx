import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { DEFAULT_SETTINGS, INITIAL_GAZA_ZONES } from '../lib/pricing';
import { DeliveryZone, PlatformSettings, Profile, UserNotification, Wallet, UserRoleType } from '../types';
import { mapSupabaseZone } from '../services/supabaseCitizenData';
import { subscribeToOwnNotifications, subscribeToOwnWallet } from '../services/supabasePortalData';

interface AuthContextValue {
  user: User | null; profile: Profile | null; wallet: Wallet | null; isAdmin: boolean;
  authReady: boolean; settings: PlatformSettings; zones: DeliveryZone[]; roles: UserRoleType[];
  notifications: UserNotification[]; unreadCount: number;
  signInWithGoogle: () => Promise<void>; logout: () => Promise<void>;
  refreshProfile: () => Promise<void>; refreshPublicConfig: () => Promise<void>;
}
const AuthContext = createContext<AuthContextValue | null>(null);

function mapProfile(row: any, user: User): Profile {
  return {
    uid: row.id, fullName: row.full_name || user.user_metadata?.full_name || 'مستخدم مِرسال',
    email: row.email || user.email || '', phone: row.phone || user.phone || '',
    role: row.role || 'citizen', status: row.status || 'active', isBanned: Boolean(row.is_banned),
    banReason: row.ban_reason || undefined, banExpiresAt: row.ban_expires_at || undefined,
    captainApproved: Boolean(row.captain_approved), captainAvailable: Boolean(row.captain_available),
    merchantId: row.merchant_id || undefined, createdAt: row.created_at, updatedAt: row.updated_at,
  };
}
function mapWallet(row: any, profile: Profile): Wallet {
  return { id: row.id, ownerId: row.owner_id, ownerName: profile.fullName, ownerPhone: profile.phone,
    walletType: row.wallet_type, balance: Number(row.balance || 0), totalCredited: Number(row.total_credited || 0),
    totalDebited: Number(row.total_debited || 0), currency: row.currency || 'ILS', updatedAt: row.updated_at };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [roles, setRoles] = useState<UserRoleType[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [settings, setSettings] = useState<PlatformSettings>({ ...DEFAULT_SETTINGS, updatedAt: new Date().toISOString() });
  const [zones, setZones] = useState<DeliveryZone[]>(INITIAL_GAZA_ZONES.map(z => ({ ...z, updatedAt: new Date().toISOString() })));
  const [notifications, setNotifications] = useState<UserNotification[]>([]);

  const refreshPublicConfig = useCallback(async () => {
    const [{ data: setting, error: settingError }, { data: zoneRows, error: zoneError }] = await Promise.all([
      supabase.from('platform_settings').select('*').limit(1).maybeSingle(),
      supabase.from('delivery_zones').select('*').order('name_ar'),
    ]);
    if (settingError) throw settingError;
    if (zoneError) throw zoneError;
    if (setting) setSettings({ ...DEFAULT_SETTINGS, platformName: setting.platform_name || DEFAULT_SETTINGS.platformName,
      tagline: setting.tagline || DEFAULT_SETTINGS.tagline, minDeliveryFee: Number(setting.min_delivery_fee ?? 7),
      includedKm: Number(setting.included_km ?? 5), extraKmRate: Number(setting.extra_km_rate ?? 1.5),
      companySharePct: Number(setting.company_share_pct ?? 20), captainSharePct: Number(setting.captain_share_pct ?? 80),
      cashEnabled: Boolean(setting.cash_enabled), maintenanceMode: Boolean(setting.maintenance_mode),
      registrationOpen: Boolean(setting.registration_open), updatedAt: setting.updated_at || new Date().toISOString() });
    if (zoneRows?.length) setZones(zoneRows.map(mapSupabaseZone));
  }, []);

  const refreshProfile = useCallback(async () => {
    const { data: { user: current }, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    setUser(current);
    if (!current) { setProfile(null); setWallet(null); setIsAdmin(false); setRoles([]); setNotifications([]); return; }
    const [{ data: row, error }, { data: roles, error: roleError }] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', current.id).maybeSingle(),
      supabase.from('user_roles').select('role').eq('user_id', current.id),
    ]);
    if (error) throw error;
    if (roleError) throw roleError;
    if (!row) throw new Error('ملف حسابك غير موجود في قاعدة مِرسال. يرجى التواصل مع الإدارة.');
    const p = mapProfile(row, current);
    const roleNames = (roles || []).map((r: any) => r.role as UserRoleType);
    const mergedRoles = Array.from(new Set<UserRoleType>([p.role, ...roleNames]));
    const admin = mergedRoles.includes('admin') || p.role === 'admin';
    setProfile(p); setRoles(mergedRoles); setIsAdmin(admin);
    const { data: walletRows, error: walletError } = await supabase.from('wallets').select('*').eq('owner_id', current.id).eq('wallet_type', p.role).order('updated_at', { ascending: false }).limit(1);
    if (walletError) throw walletError;
    setWallet(walletRows?.[0] ? mapWallet(walletRows[0], p) : null);
  }, []);

  useEffect(() => {
    let mounted = true;
    void supabase.auth.getSession().then(async ({ data, error }) => {
      if (error) throw error;
      if (!mounted) return;
      setUser(data.session?.user ?? null);
      await refreshProfile();
    }).catch(error => console.error('[MERSAL] Supabase auth bootstrap:', error)).finally(() => { if (mounted) setAuthReady(true); });
    void refreshPublicConfig().catch(error => console.error('[MERSAL] Supabase public config:', error));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      queueMicrotask(() => { void refreshProfile().catch(error => console.error('[MERSAL] profile refresh:', error)); });
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, [refreshProfile, refreshPublicConfig]);

  useEffect(() => {
    if (!user || !profile) { setWallet(null); setNotifications([]); return; }
    const stopWallet = subscribeToOwnWallet(user.id, row => setWallet(row ? mapWallet(row, profile) : null), profile.role);
    const stopNotifications = subscribeToOwnNotifications(user.id, rows => setNotifications(rows.map((r: any) => ({
      id: r.id, userId: r.user_id, title: r.title, body: r.body, category: r.category,
      isRead: Boolean(r.is_read), link: r.link || undefined, createdAt: r.created_at,
    }))));
    return () => { stopWallet(); stopNotifications(); };
  }, [user?.id, profile?.uid]);

  const logout = useCallback(async () => { const { error } = await supabase.auth.signOut(); if (error) throw error; }, []);
  const signInWithGoogle = useCallback(async () => { throw new Error('تسجيل الدخول عبر Google غير مفعّل في مِرسال. استخدم رقم الجوال وكلمة المرور.'); }, []);
  const unreadCount = useMemo(() => notifications.filter(n => !n.isRead).length, [notifications]);
  return <AuthContext.Provider value={{ user, profile, wallet, isAdmin, authReady, settings, zones, roles, notifications, unreadCount, signInWithGoogle, logout, refreshProfile, refreshPublicConfig }}>{children}</AuthContext.Provider>;
};
export function useAuth() { const ctx = useContext(AuthContext); if (!ctx) throw new Error('useAuth must be used within AuthProvider'); return ctx; }
