import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeftRight,
  Ban,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Download,
  Eye,
  FileImage,
  Headphones,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Store,
  Sun,
  Ticket,
  Truck,
  Users,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import { MersalLogo } from '../components/MersalLogo';
import { GenericStatusText, OrderStatusText } from '../components/StatusText';
import { OrderTimelineModal } from '../components/OrderTimelineModal';
import {
  AdminAiInsightsPanel,
  AdminLiveChatCenter,
  AdminManualPaymentsAndContactPanel,
  AdminRefundsAndCancellationsPanel,
} from '../components/AdminExtraPanels';
import { AdminProductsPanel } from '../components/AdminProductsPanel';
import {
  Customer360Modal,
  LegalAboutAndRolesPanel,
  SmartDispatchControlPanel,
  SmartRegistrationControlPanel,
  SmsAndOtpCenterPanel,
  VestCustodyAndReconciliationPanel,
} from '../components/AdminV9Panels';
import {
  IdentityAndDuplicatePanel,
  PermissionsCenterPanel,
  ProviderManagementPanel,
  ReceiptFraudMonitorPanel,
  ReleaseCenterPanel,
  ServiceAndContactMonitorPanel,
  SystemDiagnosticsPanel,
} from '../components/AdminV12toV16Panels';
import { AdminProfitReportsPanel } from '../components/AdminProfitReportsPanel';
import { buildSemiAnnualProfitReport, buildWeeklyProfitReport } from '../lib/profitReports';
import { GazaMapMarker, GazaRealMap } from '../components/GazaRealMap';
import { resolveZoneCoords } from '../lib/gazaGeo';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { extractFriendlyError } from '../lib/firebase';
import {
  exportToCsv,
  formatDateTime,
  formatMoney,
  ONBOARDING_STATUS_LABELS,
  WALLET_TX_LABELS,
  WITHDRAWAL_STATUS_LABELS,
} from '../lib/pricing';
import { PAYMENT_ADAPTERS } from '../services/payments';
import {
  adminCollectRegistrationFee,
  adminCreateReversalEntry,
  adminProvisionMissingEntityWallets,
  adminReplyTicket,
  adminReviewCaptainApp,
  adminReviewMerchantApp,
  adminSaveCoupon,
  adminSaveSettings,
  adminSaveZone,
  adminToggleBanPhone,
  adminToggleWalletSuspend,
  adminUnbanPhone,
  adminUpdateUserRole,
  dispatchOrderToCaptains,
  fetchRecentAdminData,
  reviewTopupRequest,
  reviewWithdrawalRequest,
  settleOrderAtomically,
  transitionOrderStatus,
} from '../services/mersalService';
import {
  AuditLog,
  BlockedPhone,
  CaptainApplication,
  Coupon,
  DeliveryZone,
  DispatchMode,
  ManualPaymentMethod,
  Merchant,
  MerchantApplication,
  OnboardingStatus,
  Order,
  OrderCancellationRequest,
  PlatformSettings,
  Profile,
  RefundRequest,
  SupportConversation,
  SupportTicket,
  TopupRequest,
  Wallet,
  WalletTransaction,
  WithdrawalRequest,
  WithdrawalStatus,
} from '../types';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';

type AdminTab =
  | 'dashboard'
  | 'orders'
  | 'captains'
  | 'merchants'
  | 'wallets'
  | 'profit-reports'
  | 'ledger'
  | 'finance'
  | 'refunds'
  | 'payments-config'
  | 'support-chat'
  | 'users'
  | 'sms-center'
  | 'dispatch-center'
  | 'vest-custody'
  | 'legal-about'
  | 'releases'
  | 'permissions-center'
  | 'providers-center'
  | 'identity-center'
  | 'receipt-monitor'
  | 'service-gate'
  | 'diagnostics'
  | 'settings'
  | 'support';

const ONBOARDING_OPTIONS: OnboardingStatus[] = [
  'new',
  'pending_review',
  'documents_required',
  'pending_registration_fee',
  'approved',
  'active',
  'suspended',
  'rejected',
];

const WITHDRAWAL_OPTIONS: WithdrawalStatus[] = [
  'pending',
  'under_review',
  'approved',
  'processing',
  'completed',
  'rejected',
  'cancelled',
];

export const AdminPortal: React.FC = () => {
  const { isAdmin, profile, zones, settings, refreshPublicConfig, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast, confirmAction } = useToast();

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [topups, setTopups] = useState<TopupRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [captainApps, setCaptainApps] = useState<CaptainApplication[]>([]);
  const [merchantApps, setMerchantApps] = useState<MerchantApplication[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [blockedPhones, setBlockedPhones] = useState<BlockedPhone[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [walletTxs, setWalletTxs] = useState<WalletTransaction[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [manualPaymentMethods, setManualPaymentMethods] = useState<ManualPaymentMethod[]>([]);
  const [refunds, setRefunds] = useState<RefundRequest[]>([]);
  const [cancellations, setCancellations] = useState<OrderCancellationRequest[]>([]);
  const [conversations, setConversations] = useState<SupportConversation[]>([]);

  // Filters
  const [dashPeriod, setDashPeriod] = useState<'today' | 'week' | 'month' | 'all'>('all');
  const [dashSearch, setDashSearch] = useState('');
  const [dashStatus, setDashStatus] = useState('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderFilter, setOrderFilter] = useState('all');
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [capSearch, setCapSearch] = useState('');
  const [merSearch, setMerSearch] = useState('');
  const [walletSearch, setWalletSearch] = useState('');
  const [walletTypeFilter, setWalletTypeFilter] = useState<'all' | 'citizen' | 'captain' | 'merchant' | 'company'>('all');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState('all');
  const [ledgerSideFilter, setLedgerSideFilter] = useState<'all' | 'debit' | 'credit'>('all');

  // Review notes & references maps
  const [appNotes, setAppNotes] = useState<Record<string, string>>({});
  const [feeRefs, setFeeRefs] = useState<Record<string, string>>({});
  const [capZoneEdits, setCapZoneEdits] = useState<Record<string, string[]>>({});
  const [withdrawalRefs, setWithdrawalRefs] = useState<Record<string, string>>({});
  const [withdrawalNotes, setWithdrawalNotes] = useState<Record<string, string>>({});
  const [topupNotes, setTopupNotes] = useState<Record<string, string>>({});
  const [commissionEdits, setCommissionEdits] = useState<Record<string, string>>({});

  // Modals
  const [dispatchTarget, setDispatchTarget] = useState<Order | null>(null);
  const [dispatchMode, setDispatchMode] = useState<Exclude<DispatchMode, 'unassigned'>>('all_available');
  const [dispatchLimit, setDispatchLimit] = useState('3');
  const [manualCaptainIds, setManualCaptainIds] = useState<string[]>([]);
  const [timelineOrder, setTimelineOrder] = useState<Order | null>(null);

  const [docPreviewCap, setDocPreviewCap] = useState<CaptainApplication | null>(null);
  const [docPreviewMer, setDocPreviewMer] = useState<MerchantApplication | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<TopupRequest | null>(null);
  const [inspectWallet, setInspectWallet] = useState<Wallet | null>(null);
  const [customer360, setCustomer360] = useState<Profile | null>(null);
  const [reversalTarget, setReversalTarget] = useState<WalletTransaction | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [suspendTarget, setSuspendTarget] = useState<Wallet | null>(null);
  const [suspendReason, setSuspendReason] = useState('');

  // Ban form
  const [banPhoneInput, setBanPhoneInput] = useState('');
  const [banReason, setBanReason] = useState('');
  const [banPermanent, setBanPermanent] = useState(true);
  const [banExpires, setBanExpires] = useState('');
  const [banUid, setBanUid] = useState<string | undefined>(undefined);

  // Zone & Coupon drafts
  const [newZoneName, setNewZoneName] = useState('');
  const [newZoneFee, setNewZoneFee] = useState('7');
  const [newZoneId, setNewZoneId] = useState('');
  const [cCode, setCCode] = useState('');
  const [cType, setCType] = useState<'fixed' | 'percent'>('fixed');
  const [cVal, setCVal] = useState('5');
  const [cMin, setCMin] = useState('10');
  const [cMax, setCMax] = useState('100');

  // Settings & Support replies
  const [settingsDraft, setSettingsDraft] = useState<PlatformSettings>(settings);
  const [replies, setReplies] = useState<Record<string, string>>({});

  useEffect(() => {
    setSettingsDraft(settings);
  }, [settings]);

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const data = await fetchRecentAdminData();
      setProfiles(data.profiles);
      setOrders(data.orders);
      setTopups(data.topups);
      setWithdrawals(data.withdrawals);
      setCaptainApps(data.captainApps);
      setMerchantApps(data.merchantApps);
      setTickets(data.tickets);
      setAuditLogs(data.auditLogs);
      setBlockedPhones(data.blockedPhones);
      setWallets(data.wallets);
      setWalletTxs(data.walletTxs || []);
      setCoupons(data.coupons);
      setMerchants(data.merchants);
      setManualPaymentMethods(data.manualPaymentMethods || []);
      setRefunds(data.refunds || []);
      setCancellations(data.cancellations || []);
      setConversations(data.conversations || []);
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const captains = useMemo(() => profiles.filter((p) => p.role === 'captain' || p.captainApproved), [profiles]);
  const citizensCount = profiles.filter((p) => p.role === 'citizen').length;
  const completedOrders = orders.filter((o) => o.status === 'completed');
  const cancelledOrders = orders.filter((o) => o.status === 'cancelled');
  const activeOrders = orders.filter((o) => !['completed', 'cancelled'].includes(o.status));
  const grossRevenue = completedOrders.reduce((s, o) => s + o.totalPrice, 0);
  const companyRevenue = completedOrders.reduce((s, o) => s + o.companyShare, 0);
  const captainDues = completedOrders.reduce((s, o) => s + o.captainShare, 0);
  const companyWallet = wallets.find((w) => w.id === 'company');
  const totalWalletBalances = wallets.filter((w) => w.id !== 'company').reduce((s, w) => s + w.balance, 0);
  const totalReservedBalances = wallets.filter((w) => w.id !== 'company').reduce((s, w) => s + (w.reservedBalance ?? 0), 0);
  const regFeesCollected = walletTxs.filter((t) => t.type === 'registration_fee').reduce((s, t) => s + t.amount, 0);

  const pendingTopupsCount = topups.filter((t) => t.status === 'pending').length;
  const pendingWithdrawalsCount = withdrawals.filter((w) => ['pending', 'requested', 'under_review', 'processing'].includes(w.status)).length;
  const pendingCapAppsCount = captainApps.filter((a) => ['new', 'pending', 'pending_review', 'documents_required', 'pending_registration_fee'].includes(a.status)).length;
  const pendingMerAppsCount = merchantApps.filter((a) => ['new', 'pending', 'pending_review', 'documents_required', 'pending_registration_fee'].includes(a.status)).length;
  const openTicketsCount = tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length;
  const pendingCancellationsCount = cancellations.filter((c) => c.status === 'pending').length;
  const pendingRefundsCount = refunds.filter((r) => r.status === 'pending').length;
  const openSupportChatsCount = conversations.filter((c) => c.status === 'open' || c.unreadByAdmin > 0).length;

  const zoneChartData = useMemo(() => {
    const map: Record<string, { zone: string; orders: number; revenue: number }> = {};
    for (const o of orders) {
      if (!map[o.zoneName]) map[o.zoneName] = { zone: o.zoneName, orders: 0, revenue: 0 };
      map[o.zoneName].orders += 1;
      if (o.status === 'completed') map[o.zoneName].revenue += o.totalPrice;
    }
    return Object.values(map).slice(0, 8);
  }, [orders]);

  const dailyRevenueData = useMemo(() => {
    const buckets: Array<{ key: string; label: string; revenue: number; commission: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      buckets.push({
        key: d.toISOString().slice(0, 10),
        label: new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short' }).format(d),
        revenue: 0,
        commission: 0,
      });
    }
    const idxMap = new Map(buckets.map((b, i) => [b.key, i]));
    for (const o of completedOrders) {
      const key = (o.updatedAt || o.createdAt).slice(0, 10);
      const i = idxMap.get(key);
      if (i !== undefined) {
        buckets[i].revenue = Number((buckets[i].revenue + o.totalPrice).toFixed(2));
        buckets[i].commission = Number((buckets[i].commission + o.companyShare).toFixed(2));
      }
    }
    return buckets;
  }, [completedOrders]);

  const ledgerSummary = useMemo(() => {
    let totalCredit = 0;
    let totalDebit = 0;
    let reversals = 0;
    for (const t of walletTxs) {
      const isCredit = t.entrySide
        ? t.entrySide === 'credit'
        : ['topup', 'transfer_in', 'order_earning', 'company_commission', 'merchant_payout', 'refund', 'release', 'registration_fee'].includes(t.type);
      if (isCredit) totalCredit += t.amount;
      else totalDebit += t.amount;
      if (t.type === 'reversal') reversals += 1;
    }
    return { totalCredit, totalDebit, net: totalCredit - totalDebit, reversals };
  }, [walletTxs]);

  const weeklyProfitSummary = useMemo(
    () => buildWeeklyProfitReport(orders, walletTxs, 12),
    [orders, walletTxs],
  );
  const semiAnnualProfitSummary = useMemo(
    () => buildSemiAnnualProfitReport(orders, walletTxs),
    [orders, walletTxs],
  );

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (orderFilter !== 'all' && o.status !== orderFilter) return false;
      if (orderSearch.trim()) {
        const q = orderSearch.toLowerCase();
        return (
          o.orderCode.toLowerCase().includes(q) ||
          o.citizenName.toLowerCase().includes(q) ||
          o.zoneName.toLowerCase().includes(q) ||
          (o.captainName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [orders, orderFilter, orderSearch]);

  const filteredUsers = useMemo(() => {
    return profiles.filter((p) => {
      if (roleFilter !== 'all' && p.role !== roleFilter) return false;
      if (userSearch.trim()) {
        const q = userSearch.toLowerCase();
        return (
          p.fullName.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          (p.phone || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [profiles, roleFilter, userSearch]);

  const filteredCapApps = useMemo(() => {
    const q = capSearch.trim().toLowerCase();
    if (!q) return captainApps;
    return captainApps.filter(
      (a) =>
        a.fullName.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        (a.nationalId || '').includes(q),
    );
  }, [captainApps, capSearch]);

  const filteredMerApps = useMemo(() => {
    const q = merSearch.trim().toLowerCase();
    if (!q) return merchantApps;
    return merchantApps.filter(
      (a) =>
        a.businessName.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        (a.ownerFullName || '').toLowerCase().includes(q),
    );
  }, [merchantApps, merSearch]);

  const dashOrders = useMemo(() => {
    const now = Date.now();
    const q = dashSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (dashPeriod !== 'all') {
        const ts = new Date(o.createdAt).getTime();
        const diffDays = (now - ts) / (1000 * 60 * 60 * 24);
        if (dashPeriod === 'today' && diffDays > 1) return false;
        if (dashPeriod === 'week' && diffDays > 7) return false;
        if (dashPeriod === 'month' && diffDays > 30) return false;
      }
      if (dashStatus !== 'all' && o.status !== dashStatus) return false;
      if (q) {
        return (
          o.orderCode.toLowerCase().includes(q) ||
          o.citizenName.toLowerCase().includes(q) ||
          o.zoneName.toLowerCase().includes(q) ||
          (o.merchantName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [orders, dashPeriod, dashStatus, dashSearch]);

  const gazaMapMarkers = useMemo<GazaMapMarker[]>(() => {
    const items: GazaMapMarker[] = [];
    for (const m of merchants) {
      const pt = resolveZoneCoords(m.zoneId, m.zoneName || m.address);
      items.push({
        id: `mer_${m.id}`,
        lat: pt.lat + 0.0018,
        lng: pt.lng + 0.0018,
        title: `متجر: ${m.name}`,
        subtitle: `${m.zoneName || m.zoneId} · ${m.phone}`,
        kind: 'merchant',
      });
    }
    for (const o of activeOrders.slice(0, 40)) {
      const pt =
        typeof o.dropoffLat === 'number' && typeof o.dropoffLng === 'number'
          ? { lat: o.dropoffLat, lng: o.dropoffLng }
          : resolveZoneCoords(o.zoneId, o.zoneName);
      items.push({
        id: `ord_${o.id}`,
        lat: pt.lat,
        lng: pt.lng,
        title: `طلب ${o.orderCode} (${formatMoney(o.totalPrice)})`,
        subtitle: `${o.citizenName} · ${o.zoneName}`,
        kind: 'order',
      });
    }
    return items;
  }, [merchants, activeOrders]);

  const walletTotalsByType = useMemo(() => {
    const res = {
      citizen: { count: 0, balance: 0 },
      captain: { count: 0, balance: 0 },
      merchant: { count: 0, balance: 0 },
      company: { count: 0, balance: 0 },
    };
    for (const w of wallets) {
      res[w.walletType].count += 1;
      res[w.walletType].balance += w.balance;
    }
    return res;
  }, [wallets]);

  const filteredWallets = useMemo(() => {
    const q = walletSearch.trim().toLowerCase();
    return wallets.filter((w) => {
      if (walletTypeFilter !== 'all' && w.walletType !== walletTypeFilter) return false;
      if (!q) return true;
      return (
        w.ownerName.toLowerCase().includes(q) ||
        (w.ownerPhone || '').toLowerCase().includes(q) ||
        w.walletType.toLowerCase().includes(q) ||
        w.id.toLowerCase().includes(q)
      );
    });
  }, [wallets, walletSearch, walletTypeFilter]);

  const filteredLedger = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return walletTxs.filter((t) => {
      if (ledgerTypeFilter !== 'all' && t.type !== ledgerTypeFilter) return false;
      if (ledgerSideFilter !== 'all' && t.entrySide !== ledgerSideFilter) return false;
      if (q) {
        return (
          (t.referenceCode || '').toLowerCase().includes(q) ||
          (t.description || '').toLowerCase().includes(q) ||
          (t.counterpartyName || '').toLowerCase().includes(q) ||
          (t.walletId || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [walletTxs, ledgerSearch, ledgerTypeFilter, ledgerSideFilter]);

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#0B192C] text-[#FAF8F3] flex items-center justify-center p-6" dir="rtl">
        <div className="max-w-md w-full rounded-2xl border border-[#D4AF37]/40 bg-[#112036] p-8 text-center space-y-4">
          <MersalLogo className="w-16 h-16 rounded-2xl border-2 border-[#D4AF37] mx-auto" />
          <h1 className="text-xl font-black text-[#F5DE8A]">وصول مقيد لإدارة المنصة</h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            هذه البوابة محصورة للمديرين المعتمدين فقط لحماية بيانات المنصة والسجل المالي.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link to="/login?role=admin" className="gold-btn px-5 py-2.5 rounded-xl text-xs font-black">
              دخول الإدارة
            </Link>
            <Link to="/" className="px-5 py-2.5 rounded-xl text-xs font-bold border border-white/15 hover:bg-white/5">
              الرئيسية
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }> = [
    { id: 'dashboard', label: 'لوحة القيادة', icon: LayoutDashboard },
    { id: 'orders', label: 'الطلبات والتوزيع', icon: Package, badge: activeOrders.length },
    { id: 'captains', label: 'اعتماد الكباتن', icon: Truck, badge: pendingCapAppsCount },
    { id: 'merchants', label: 'اعتماد التجار', icon: Store, badge: pendingMerAppsCount },
    { id: 'wallets', label: 'المحافظ المستقلة', icon: WalletIcon },
    { id: 'profit-reports', label: 'الأرباح (أسبوعي / نصف سنوي)', icon: ClipboardCheck },
    { id: 'ledger', label: 'دفتر القيد المزدوج', icon: BookOpen },
    { id: 'finance', label: 'الشحن والسحب', icon: ArrowLeftRight, badge: pendingTopupsCount + pendingWithdrawalsCount },
    { id: 'refunds', label: 'الإلغاءات والاسترداد', icon: RotateCcw, badge: pendingCancellationsCount + pendingRefundsCount },
    { id: 'payments-config', label: 'طرق الشحن والتواصل', icon: CreditCard },
    { id: 'support-chat', label: 'المحادثات المباشرة', icon: Headphones, badge: openSupportChatsCount },
    { id: 'users', label: 'المستخدمون و 360°', icon: Users },
    { id: 'sms-center', label: 'مركز SMS و OTP', icon: MessageSquare },
    { id: 'dispatch-center', label: 'التوزيع الذكي', icon: Sliders },
    { id: 'vest-custody', label: 'عُهد الفيست والمطابقة', icon: ShieldCheck },
    { id: 'legal-about', label: 'الشركة والصلاحيات', icon: ShieldAlert },
    { id: 'service-gate', label: 'استقبال الطلبات والاتصالات', icon: Sliders },
    { id: 'releases', label: 'مركز الإصدارات والتحديثات', icon: RotateCcw },
    { id: 'permissions-center', label: 'صلاحيات الكباتن والتجار', icon: ShieldCheck },
    { id: 'providers-center', label: 'مزودو الدفع و Jawwal Pay', icon: CreditCard },
    { id: 'identity-center', label: 'الهويات وفتح حساب جديد', icon: Users },
    { id: 'receipt-monitor', label: 'مراقبة الوصولات والمراجع', icon: BookOpen },
    { id: 'diagnostics', label: 'تشخيص النظام والجاهزية', icon: ShieldCheck },
    { id: 'settings', label: 'المناطق والرسوم', icon: Settings },
    { id: 'support', label: 'الدعم والتدقيق', icon: Ticket, badge: openTicketsCount },
  ];

  const handleDispatch = async () => {
    if (!dispatchTarget || !profile) return;
    setBusy(true);
    try {
      const count = await dispatchOrderToCaptains({
        order: dispatchTarget,
        mode: dispatchMode,
        allCaptains: captains,
        limitedCount: Number(dispatchLimit) || 3,
        targetZoneId: dispatchTarget.zoneId,
        selectedCaptainIds: manualCaptainIds,
        adminName: profile.fullName,
      });
      setDispatchTarget(null);
      setManualCaptainIds([]);
      await loadAll();
      showToast(`تم إرسال عروض التوصيل بنجاح إلى ${count} كابتن.`, 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewCaptain = async (a: CaptainApplication, status: OnboardingStatus) => {
    setBusy(true);
    try {
      const selectedZones = capZoneEdits[a.id] ?? a.requestedZoneIds ?? [];
      const note = appNotes[a.id] || `تم تحديث حالة الطلب إلى ${ONBOARDING_STATUS_LABELS[status] || status}`;
      await adminReviewCaptainApp(a, status, note, selectedZones);
      await loadAll();
      showToast(`تم تحديث حالة طلب الكابتن ${a.fullName}.`, 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCollectCaptainFee = async (a: CaptainApplication) => {
    const fee = settings.captainRegistrationFee ?? 100;
    const ok = await confirmAction({
      title: `تأكيد تحصيل رسوم كابتن (${formatMoney(fee)})`,
      description: `سيُقيّد مبلغ ${formatMoney(fee)} لمرة واحدة فقط في محفظة الشركة لصالح ${a.fullName}.`,
      confirmText: 'تأكيد التحصيل',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await adminCollectRegistrationFee('captain', a, fee, feeRefs[a.id] || '');
      await loadAll();
      showToast('تم تحصيل وتوثيق رسوم تسجيل الكابتن بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewMerchant = async (a: MerchantApplication, status: OnboardingStatus) => {
    setBusy(true);
    try {
      const note = appNotes[a.id] || `تم تحديث حالة طلب المنشأة إلى ${ONBOARDING_STATUS_LABELS[status] || status}`;
      await adminReviewMerchantApp(a, status, note, settings.companySharePct, zones);
      await loadAll();
      showToast(`تم تحديث حالة طلب المنشأة ${a.businessName}.`, 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCollectMerchantFee = async (a: MerchantApplication) => {
    const fee = settings.merchantRegistrationFee ?? 50;
    const ok = await confirmAction({
      title: `تأكيد تحصيل رسوم منشأة (${formatMoney(fee)})`,
      description: `سيُقيّد مبلغ ${formatMoney(fee)} لمرة واحدة فقط في محفظة الشركة لصالح ${a.businessName}.`,
      confirmText: 'تأكيد التحصيل',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await adminCollectRegistrationFee('merchant', a, fee, feeRefs[a.id] || '');
      await loadAll();
      showToast('تم تحصيل وتوثيق رسوم تسجيل المنشأة بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateReversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversalTarget || !profile || !reversalReason.trim()) return;
    setBusy(true);
    try {
      await adminCreateReversalEntry(reversalTarget, reversalReason, profile);
      setReversalTarget(null);
      setReversalReason('');
      await loadAll();
      showToast('تم إنشاء قيد عكسي موثق بنجاح دون حذف القيد الأصلي.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSuspendWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspendTarget) return;
    setBusy(true);
    try {
      const nextSuspend = !suspendTarget.isSuspended;
      await adminToggleWalletSuspend(suspendTarget, nextSuspend, suspendReason || 'إجراء إداري');
      setSuspendTarget(null);
      setSuspendReason('');
      await loadAll();
      showToast(nextSuspend ? 'تم تعليق المحفظة.' : 'تم إعادة تفعيل المحفظة.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banPhoneInput.trim() || !banReason.trim()) return;
    setBusy(true);
    try {
      await adminToggleBanPhone(banPhoneInput, banReason, banPermanent, banPermanent ? undefined : banExpires, banUid);
      setBanPhoneInput('');
      setBanReason('');
      setBanExpires('');
      setBanUid(undefined);
      await loadAll();
      showToast('تم حظر رقم الهاتف وتسجيل السبب في سجل التدقيق.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddZone = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = (newZoneId || `zone_${Date.now().toString(36)}`).toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    setBusy(true);
    try {
      await adminSaveZone({
        id,
        nameAr: newZoneName.trim(),
        baseFee: Number(newZoneFee) || 7,
        includedKm: settings.includedKm,
        extraKmRate: settings.extraKmRate,
        isActive: true,
        updatedAt: new Date().toISOString(),
      });
      setNewZoneName('');
      setNewZoneId('');
      await refreshPublicConfig();
      showToast('تمت إضافة المنطقة بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminSaveSettings(settingsDraft);
      await refreshPublicConfig();
      showToast('تم حفظ إعدادات المنصة والرسوم بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = cCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!code) return;
    setBusy(true);
    try {
      await adminSaveCoupon({
        id: code,
        code,
        discountType: cType,
        discountValue: Number(cVal) || 5,
        minOrderAmount: Number(cMin) || 0,
        maxUses: Number(cMax) || 100,
        usedCount: 0,
        isActive: true,
        createdAt: new Date().toISOString(),
      });
      setCCode('');
      await loadAll();
      showToast(`تم إنشاء الكوبون ${code}.`, 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const exportOrdersReport = () => {
    exportToCsv(
      `mersal-orders-${new Date().toISOString().slice(0, 10)}.csv`,
      ['رقم الطلب', 'المواطن', 'الكابتن', 'المنطقة', 'الحالة', 'الإجمالي', 'عمولة المنصة', 'حصة الكابتن', 'التاريخ'],
      filteredOrders.map((o) => [o.orderCode, o.citizenName, o.captainName || '—', o.zoneName, o.status, o.totalPrice, o.companyShare, o.captainShare, o.createdAt]),
    );
    showToast('تم تصدير تقرير الطلبات CSV.', 'success');
  };

  const exportWalletsCsv = () => {
    exportToCsv(
      `mersal-wallets-${new Date().toISOString().slice(0, 10)}.csv`,
      ['المعرف', 'المالك', 'الهاتف', 'النوع', 'المتاح', 'المحجوز', 'المعلق', 'إجمالي الوارد', 'إجمالي الصادر', 'موقوفة'],
      filteredWallets.map((w) => [w.id, w.ownerName, w.ownerPhone || '—', w.walletType, w.balance, w.reservedBalance ?? 0, w.pendingBalance ?? 0, w.totalCredited, w.totalDebited, w.isSuspended ? 'نعم' : 'لا']),
    );
    showToast('تم تصدير تقرير المحافظ CSV.', 'success');
  };

  const exportLedgerCsv = () => {
    exportToCsv(
      `mersal-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
      ['المرجع', 'المحفظة', 'النوع', 'الجانب', 'المبلغ', 'قبل', 'بعد', 'معرف القيد المزدوج', 'عكس للقيد', 'الوصف', 'التاريخ'],
      filteredLedger.map((t) => [t.referenceCode, t.walletId, t.type, t.entrySide || '—', t.amount, t.balanceBefore, t.balanceAfter, t.pairId || '—', t.reversalOfTxId || '—', t.description, t.createdAt]),
    );
    showToast('تم تصدير دفتر القيد المزدوج CSV.', 'success');
  };

  const currentTabTitle = navItems.find((n) => n.id === tab)?.label || 'لوحة القيادة';

  const renderSidebarContent = (onSelectDone?: () => void) => (
    <div className="flex flex-col h-full bg-[#0B192C] text-[#FAF8F3]">
      <div className="p-5 border-b border-[#D4AF37]/25 flex items-center gap-3">
        <MersalLogo className="w-11 h-11 rounded-xl border-2 border-[#D4AF37] shrink-0" />
        <div className="min-w-0">
          <p className="text-base font-black text-[#F5DE8A] leading-tight">مِرسال</p>
          <p className="text-[11px] text-slate-300 truncate">مركز القيادة الإداري والمالي</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                setTab(item.id);
                onSelectDone?.();
              }}
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs font-extrabold transition-all ${
                active
                  ? 'bg-gradient-to-l from-[#D4AF37]/25 to-[#D4AF37]/10 text-[#F5DE8A] border border-[#D4AF37]/50'
                  : 'text-slate-300 hover:bg-white/6 hover:text-white border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#F5DE8A]' : 'text-[#D4AF37]/80'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {Boolean(item.badge && item.badge > 0) && (
                <span className="px-2 py-0.5 rounded-full bg-[#D4AF37] text-[#0B192C] text-[10px] font-black tabular-nums">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-1.5">
        <div className="grid grid-cols-3 gap-1 text-[10px] font-black text-center">
          <Link to="/citizen" className="py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200">المواطن</Link>
          <Link to="/captain" className="py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200">الكابتن</Link>
          <Link to="/business" className="py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200">التاجر</Link>
        </div>
        <button
          onClick={() => logout()}
          className="w-full h-9 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-extrabold flex items-center justify-center gap-2"
        >
          <LogOut className="w-3.5 h-3.5" />
          تسجيل الخروج
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--m-app)] text-[var(--m-text)] transition-colors" dir="rtl">
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen border-l border-[#D4AF37]/25 shadow-xl">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">
            {renderSidebarContent(() => setSidebarOpen(false))}
          </div>
          <div className="flex-1 bg-black/60 backdrop-blur-xs" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Executive Bar */}
        <header className="sticky top-0 z-30 h-16 m-surface border-b px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden w-10 h-10 rounded-xl m-surface-2 border flex items-center justify-center"
              aria-label="القائمة"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base lg:text-lg font-black truncate">{currentTabTitle}</h1>
              <p className="text-[11px] m-muted truncate">
                {profile?.fullName} · {profile?.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={toggleTheme}
              className="w-10 h-10 rounded-xl m-surface-2 border flex items-center justify-center hover:border-[#D4AF37]"
              title={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-[#F5DE8A]" /> : <Moon className="w-4 h-4 text-[#0B192C]" />}
            </button>
            <button
              onClick={loadAll}
              disabled={loading}
              className="h-10 px-3.5 rounded-xl navy-btn text-xs font-black inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">تحديث</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 space-y-5 max-w-[1440px] w-full mx-auto">
          {/* 1. DASHBOARD */}
          {tab === 'dashboard' && (
            <div className="space-y-5">
              {/* Pending Action Alert Strip */}
              {(pendingCapAppsCount > 0 || pendingMerAppsCount > 0 || pendingTopupsCount > 0 || pendingWithdrawalsCount > 0) && (
                <div className="m-promo-banner flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <ShieldAlert className="w-5 h-5 text-[#F5DE8A] shrink-0" />
                    <p className="text-xs font-extrabold">
                      توجد طلبات تشغيلية ومالية بانتظار المراجعة الفورية:
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {pendingCapAppsCount > 0 && (
                      <button onClick={() => setTab('captains')} className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#0B192C] text-[11px] font-black">
                        كباتن ({pendingCapAppsCount})
                      </button>
                    )}
                    {pendingMerAppsCount > 0 && (
                      <button onClick={() => setTab('merchants')} className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#0B192C] text-[11px] font-black">
                        تجار ({pendingMerAppsCount})
                      </button>
                    )}
                    {(pendingTopupsCount + pendingWithdrawalsCount) > 0 && (
                      <button onClick={() => setTab('finance')} className="px-3 py-1.5 rounded-lg bg-white/15 text-[#F5DE8A] border border-[#D4AF37]/50 text-[11px] font-black">
                        شحن/سحب ({pendingTopupsCount + pendingWithdrawalsCount})
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Overview Filter Toolbar (Period / Status / Search) */}
              <div className="m-card flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'today', label: 'اليوم' },
                    { id: 'week', label: 'آخر أسبوع' },
                    { id: 'month', label: 'آخر شهر' },
                    { id: 'all', label: 'الكل' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setDashPeriod(p.id as typeof dashPeriod)}
                      className={`m-chip text-[11px] py-1 px-3 ${dashPeriod === p.id ? 'm-chip-active' : ''}`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px] justify-end">
                  <div className="relative flex-1 max-w-[240px]">
                    <Search className="w-3.5 h-3.5 m-muted absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={dashSearch}
                      onChange={(e) => setDashSearch(e.target.value)}
                      className="m-input h-9 pr-8 text-xs"
                      placeholder="بحث سريع في الطلبات..."
                    />
                  </div>
                  <select
                    value={dashStatus}
                    onChange={(e) => setDashStatus(e.target.value)}
                    className="m-input h-9 w-36 text-xs"
                  >
                    <option value="all">كل الحالات</option>
                    <option value="searching_captain">بحث عن كابتن</option>
                    <option value="accepted">مقبول</option>
                    <option value="delivered">تم التسليم</option>
                    <option value="completed">مكتمل</option>
                    <option value="cancelled">ملغي</option>
                  </select>
                </div>
              </div>

              {/* Executive KPI Cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
                <div className="m-card">
                  <p className="text-[11px] font-bold m-muted">إجمالي المستخدمين</p>
                  <p className="text-2xl font-black tabular-nums mt-1">{profiles.length}</p>
                  <p className="text-[10px] m-muted mt-1">مواطن {citizensCount} · كابتن {captains.length} · تاجر {merchants.length}</p>
                </div>
                <div className="m-card border-[#D4AF37]/45">
                  <p className="text-[11px] font-bold m-muted">محفظة الشركة الرئيسية</p>
                  <p className="text-2xl font-black text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums mt-1">{formatMoney(companyWallet?.balance ?? 0)}</p>
                  <p className="text-[10px] m-muted mt-1">رسوم تسجيل محصلة: {formatMoney(regFeesCollected)}</p>
                </div>
                <div className="m-card">
                  <p className="text-[11px] font-bold m-muted">إيرادات الطلبات (الفترة)</p>
                  <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                    {formatMoney(dashOrders.filter((o) => o.status === 'completed').reduce((s, o) => s + o.totalPrice, 0))}
                  </p>
                  <p className="text-[10px] m-muted mt-1">إجمالي عام: {formatMoney(grossRevenue)} · عمولة {formatMoney(companyRevenue)}</p>
                </div>
                <div className="m-card">
                  <p className="text-[11px] font-bold m-muted">الطلبات التشغيلية</p>
                  <p className="text-2xl font-black tabular-nums mt-1">{dashOrders.length}</p>
                  <p className="text-[10px] m-muted mt-1">نشطة {activeOrders.length} · مكتملة {completedOrders.length} · ملغاة {cancelledOrders.length}</p>
                </div>
              </div>

              {/* Real Gaza Operations Map (Satellite Earth / Streets) */}
              <div className="m-card space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black">خريطة عمليات غزة الحقيقية (قمر صناعي وشوارع)</h3>
                    <p className="text-[11px] m-muted">تظهر المتاجر المعتمدة (م) والطلبات النشطة (ط) مع إمكانية الفتح المباشر في Google Earth.</p>
                  </div>
                  <span className="text-[11px] font-black text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums">
                    {merchants.length} متجر · {activeOrders.length} طلب نشط
                  </span>
                </div>
                <GazaRealMap
                  zoom={11}
                  heightClass="h-[320px]"
                  markers={gazaMapMarkers}
                  defaultLayer="satellite"
                  showEarthButton
                />
              </div>

              {/* Charts Row */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="m-card space-y-3">
                  <h3 className="text-sm font-black">الإيرادات والعمولات اليومية (آخر 7 أيام)</h3>
                  <div className="h-60" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={dailyRevenueData}>
                        <defs>
                          <linearGradient id="admRev" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.45} />
                            <stop offset="95%" stopColor="#D4AF37" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="rgba(148,163,184,0.18)" vertical={false} />
                        <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                        <YAxis stroke="#94a3b8" fontSize={11} />
                        <Tooltip contentStyle={{ backgroundColor: '#0B192C', border: '1px solid rgba(212,175,55,0.45)', borderRadius: 10, color: '#FAF8F3' }} />
                        <Area type="monotone" dataKey="revenue" name="الإجمالي (₪)" stroke="#D4AF37" strokeWidth={2.5} fill="url(#admRev)" />
                        <Area type="monotone" dataKey="commission" name="العمولة (₪)" stroke="#10b981" strokeWidth={2} fillOpacity={0} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="m-card space-y-3">
                  <h3 className="text-sm font-black">الطلبات حسب مناطق غزة</h3>
                  <div className="h-60" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={zoneChartData}>
                        <CartesianGrid stroke="rgba(148,163,184,0.18)" vertical={false} />
                        <XAxis dataKey="zone" stroke="#94a3b8" fontSize={11} />
                        <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                        <Tooltip contentStyle={{ backgroundColor: '#0B192C', border: '1px solid rgba(212,175,55,0.45)', borderRadius: 10, color: '#FAF8F3' }} />
                        <Bar dataKey="orders" name="عدد الطلبات" fill="#0B192C" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Financial Reconciliation Snapshot */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div className="m-card space-y-2 text-xs">
                  <h4 className="font-black text-sm">ملخص الأرصدة والالتزامات</h4>
                  <div className="flex justify-between py-1.5 border-b border-[var(--m-border)]">
                    <span className="m-muted font-bold">أرصدة المستخدمين المتاحة</span>
                    <span className="font-mono font-black tabular-nums">{formatMoney(totalWalletBalances)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[var(--m-border)]">
                    <span className="m-muted font-bold">مبالغ محجوزة لطلبات السحب</span>
                    <span className="font-mono font-black text-sky-600 dark:text-sky-400 tabular-nums">{formatMoney(totalReservedBalances)}</span>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <span className="m-muted font-bold">مستحقات الكباتن المسوّاة</span>
                    <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">{formatMoney(captainDues)}</span>
                  </div>
                </div>

                <div className="m-card space-y-2 text-xs">
                  <h4 className="font-black text-sm">توازن دفتر القيد المزدوج</h4>
                  <div className="flex justify-between py-1.5 border-b border-[var(--m-border)]">
                    <span className="m-muted font-bold">إجمالي الدائن (Credit)</span>
                    <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">{formatMoney(ledgerSummary.totalCredit)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[var(--m-border)]">
                    <span className="m-muted font-bold">إجمالي المدين (Debit)</span>
                    <span className="font-mono font-black text-rose-600 dark:text-rose-400 tabular-nums">{formatMoney(ledgerSummary.totalDebit)}</span>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <span className="m-muted font-bold">القيود العكسية الموثقة</span>
                    <span className="font-mono font-black tabular-nums">{ledgerSummary.reversals}</span>
                  </div>
                </div>

                <div className="m-card flex flex-col justify-between gap-2 text-xs">
                  <div>
                    <h4 className="font-black text-sm">تقارير التصدير السريعة</h4>
                    <p className="m-muted mt-1 leading-relaxed">صدّر سجلات الطلبات والمحافظ ودفتر القيد المزدوج بصيغة CSV UTF-8.</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={exportOrdersReport} className="h-9 rounded-xl gold-btn text-[11px] font-black inline-flex items-center justify-center gap-1">
                      <Download className="w-3.5 h-3.5" /> الطلبات
                    </button>
                    <button onClick={exportLedgerCsv} className="h-9 rounded-xl navy-btn text-[11px] font-black inline-flex items-center justify-center gap-1">
                      <Download className="w-3.5 h-3.5" /> الدفتر
                    </button>
                  </div>
                </div>
              </div>

              {/* Weekly & Semi-Annual Profit Executive Summary Strip */}
              <div className="m-card space-y-3 border border-[var(--m-border)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black">ملخص تقارير الأرباح الأسبوعية والنصف سنوية</h3>
                    <p className="text-[11px] m-muted">محسوب مباشرة من الطلبات المكتملة ورسوم التسجيل المحصلة.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('profit-reports')}
                    className="h-9 px-3.5 rounded-xl m-orange-btn text-[11px] font-black whitespace-nowrap"
                  >
                    عرض التقرير والرسوم التفصيلية
                  </button>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-xl m-surface-2 p-3">
                    <p className="text-[11px] font-bold m-muted">ربح الأسبوع الحالي</p>
                    <p className="text-lg font-black text-[var(--m-orange-text)] tabular-nums mt-0.5">
                      {formatMoney(weeklyProfitSummary.currentWeekProfit)}
                    </p>
                    <p className="text-[10px] m-muted mt-0.5 tabular-nums">
                      الأسبوع السابق: {formatMoney(weeklyProfitSummary.previousWeekProfit)}
                    </p>
                  </div>
                  <div className="rounded-xl m-surface-2 p-3">
                    <p className="text-[11px] font-bold m-muted">أرباح آخر 12 أسبوعاً</p>
                    <p className="text-lg font-black tabular-nums mt-0.5">
                      {formatMoney(weeklyProfitSummary.totalNetProfit)}
                    </p>
                    <p className="text-[10px] m-muted mt-0.5 tabular-nums">
                      {weeklyProfitSummary.totalOrders} طلب مكتمل
                    </p>
                  </div>
                  <div className="rounded-xl m-surface-2 p-3">
                    <p className="text-[11px] font-bold m-muted">{semiAnnualProfitSummary.currentHalf.label}</p>
                    <p className="text-lg font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                      {formatMoney(semiAnnualProfitSummary.currentHalf.netProfit)}
                    </p>
                    <p className="text-[10px] m-muted mt-0.5 tabular-nums">
                      هامش الربح: {semiAnnualProfitSummary.currentHalf.profitMarginPct}%
                    </p>
                  </div>
                  <div className="rounded-xl m-surface-2 p-3">
                    <p className="text-[11px] font-bold m-muted">{semiAnnualProfitSummary.previousHalf.label}</p>
                    <p className="text-lg font-black tabular-nums mt-0.5">
                      {formatMoney(semiAnnualProfitSummary.previousHalf.netProfit)}
                    </p>
                    <p className="text-[10px] m-muted mt-0.5 tabular-nums">
                      حجم الطلبات: {formatMoney(semiAnnualProfitSummary.previousHalf.grossVolume)}
                    </p>
                  </div>
                </div>
              </div>

              <AdminAiInsightsPanel
                metrics={{
                  totalOrders: orders.length,
                  activeOrders: activeOrders.length,
                  completedOrders: completedOrders.length,
                  cancelledOrders: cancelledOrders.length,
                  pendingTopups: pendingTopupsCount,
                  pendingWithdrawals: pendingWithdrawalsCount,
                  pendingCaptains: pendingCapAppsCount,
                  pendingMerchants: pendingMerAppsCount,
                  pendingRefunds: pendingRefundsCount,
                  pendingCancellations: pendingCancellationsCount,
                  openSupportChats: openSupportChatsCount,
                  totalVolume: grossRevenue,
                  companyBalance: companyWallet?.balance ?? 0,
                  totalWalletsBalance: totalWalletBalances,
                  totalReserved: totalReservedBalances,
                  captainsOnline: captains.filter((c) => c.captainAvailable && c.captainApproved).length,
                  totalMerchants: merchants.length,
                }}
              />
            </div>
          )}

          {/* 2. ORDERS & DISPATCH */}
          {tab === 'orders' && (
            <div className="space-y-4">
              <div className="m-card flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 m-muted absolute right-3 top-1/2 -translate-y-1/2" />
                    <input value={orderSearch} onChange={(e) => setOrderSearch(e.target.value)} className="m-input pr-9 h-10" placeholder="بحث برقم الطلب، المواطن، الكابتن، أو المنطقة..." />
                  </div>
                  <select value={orderFilter} onChange={(e) => setOrderFilter(e.target.value)} className="m-input w-44 h-10">
                    <option value="all">جميع الحالات</option>
                    <option value="searching_captain">بحث عن كابتن</option>
                    <option value="offered">معروض</option>
                    <option value="accepted">مقبول</option>
                    <option value="picked_up">تم الاستلام</option>
                    <option value="delivered">تم التسليم</option>
                    <option value="completed">مكتمل</option>
                    <option value="cancelled">ملغي</option>
                  </select>
                </div>
                <button onClick={exportOrdersReport} className="h-10 px-4 rounded-xl gold-btn text-xs font-black inline-flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5" /> تصدير CSV
                </button>
              </div>

              <div className="m-card p-0 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="m-surface-2 border-b border-[var(--m-border)] font-black">
                      <tr>
                        <th className="px-4 py-3 text-right">الطلب</th>
                        <th className="px-4 py-3 text-right">العميل / المنطقة</th>
                        <th className="px-4 py-3 text-right">الكابتن</th>
                        <th className="px-4 py-3 text-left">الإجمالي</th>
                        <th className="px-4 py-3 text-right">الحالة</th>
                        <th className="px-4 py-3 text-right">الإجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--m-border)]">
                      {filteredOrders.map((o) => (
                        <tr key={o.id} className="hover:bg-[var(--m-surface-2)]/50">
                          <td className="px-4 py-3">
                            <p className="font-mono font-black text-[#9F7C33] dark:text-[#F5DE8A]">{o.orderCode}</p>
                            <p className="text-[10px] m-muted">{formatDateTime(o.createdAt)}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-bold">{o.citizenName}</p>
                            <p className="text-[11px] m-muted">{o.zoneName}</p>
                          </td>
                          <td className="px-4 py-3 font-bold">{o.captainName || 'غير مسند'}</td>
                          <td className="px-4 py-3 text-left font-mono font-black tabular-nums">{formatMoney(o.totalPrice)}</td>
                          <td className="px-4 py-3"><OrderStatusText status={o.status} variant="adaptive" /></td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2 font-black">
                              {['pending', 'searching_captain', 'offered'].includes(o.status) && (
                                <button onClick={() => setDispatchTarget(o)} className="text-[#9F7C33] dark:text-[#F5DE8A] hover:underline inline-flex items-center gap-1">
                                  <Send className="w-3 h-3" /> توزيع
                                </button>
                              )}
                              {o.status === 'delivered' && !o.settled && profile && (
                                <button
                                  onClick={async () => {
                                    await settleOrderAtomically(o.id, profile);
                                    await loadAll();
                                    showToast('تمت تسوية الطلب.', 'success');
                                  }}
                                  className="text-emerald-600 dark:text-emerald-400 hover:underline"
                                >
                                  تسوية
                                </button>
                              )}
                              <button onClick={() => setTimelineOrder(o)} className="m-muted hover:underline">السجل</button>
                              {!['completed', 'cancelled'].includes(o.status) && profile && (
                                <button
                                  onClick={async () => {
                                    const ok = await confirmAction({
                                      title: `إلغاء إداري للطلب ${o.orderCode}`,
                                      description: 'سيتم إلغاء الطلب وتوثيق الإجراء.',
                                      confirmText: 'تأكيد الإلغاء',
                                      danger: true,
                                    });
                                    if (!ok) return;
                                    await transitionOrderStatus({ order: o, nextStatus: 'cancelled', actor: profile, isAdmin: true, note: 'إلغاء إداري' });
                                    await loadAll();
                                  }}
                                  className="text-rose-600 dark:text-rose-400 hover:underline"
                                >
                                  إلغاء
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                      {filteredOrders.length === 0 && (
                        <tr><td colSpan={6} className="px-4 py-10 text-center m-muted font-bold">لا توجد طلبات مطابقة.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 3. CAPTAIN APPROVALS (8 STATES + DOC PREVIEW + 100 ILS FEE) */}
          {tab === 'captains' && (
            <div className="space-y-4">
              <div className="m-card flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-black">طلبات اعتماد الكباتن ({captainApps.length})</h2>
                  <p className="text-[11px] m-muted">مراجعة المستندات، 8 حالات تشغيلية، وتحصيل رسوم {formatMoney(settings.captainRegistrationFee ?? 100)} لمرة واحدة.</p>
                </div>
                <input value={capSearch} onChange={(e) => setCapSearch(e.target.value)} className="m-input w-64 h-10" placeholder="بحث بالاسم أو الهاتف أو الهوية..." />
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {filteredCapApps.map((a) => {
                  const zoneSelection = capZoneEdits[a.id] ?? a.requestedZoneIds ?? [];
                  return (
                    <div key={a.id} className="m-card space-y-3 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {a.personalPhotoUrl ? (
                            <img src={a.personalPhotoUrl} alt={a.fullName} className="w-11 h-11 rounded-xl object-cover border border-[#D4AF37] shrink-0" />
                          ) : (
                            <div className="w-11 h-11 rounded-xl m-surface-2 border flex items-center justify-center shrink-0">
                              <Truck className="w-5 h-5 text-[#D4AF37]" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-black truncate">{a.fullName}</p>
                            <p className="font-mono text-[11px] m-muted" dir="ltr">{a.phone} · {a.vehicleType}</p>
                          </div>
                        </div>
                        <GenericStatusText status={a.status} variant="adaptive" />
                      </div>

                      <div className="grid grid-cols-2 gap-2 m-surface-2 rounded-xl p-2.5 text-[11px]">
                        <p><span className="m-muted font-bold">الهوية:</span> <span className="font-mono font-black">{a.nationalId || a.nationalIdLast4 || '—'}</span></p>
                        <p><span className="m-muted font-bold">اللوحة:</span> <span className="font-mono font-black">{a.plateNumber || '—'}</span></p>
                        <p><span className="m-muted font-bold">المستحقات:</span> <span className="font-bold">{a.payoutMethod || '—'}</span></p>
                        <p><span className="m-muted font-bold">الرسوم:</span> <span className={a.registrationFeePaid ? 'text-emerald-600 dark:text-emerald-400 font-black' : 'text-amber-600 dark:text-amber-300 font-black'}>{a.registrationFeePaid ? 'مدفوعة ✓' : 'غير مدفوعة'}</span></p>
                      </div>

                      {/* Zones edit */}
                      <div className="flex flex-wrap gap-1">
                        {zones.slice(0, 10).map((z) => {
                          const on = zoneSelection.includes(z.id);
                          return (
                            <button
                              key={z.id}
                              type="button"
                              onClick={() =>
                                setCapZoneEdits((prev) => ({
                                  ...prev,
                                  [a.id]: on ? zoneSelection.filter((id) => id !== z.id) : [...zoneSelection, z.id],
                                }))
                              }
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${on ? 'bg-[#0B192C] text-[#F5DE8A] border-[#D4AF37]' : 'm-surface-2 m-muted'}`}
                            >
                              {z.nameAr}
                            </button>
                          );
                        })}
                      </div>

                      <input
                        value={appNotes[a.id] ?? a.reviewNote ?? ''}
                        onChange={(e) => setAppNotes((prev) => ({ ...prev, [a.id]: e.target.value }))}
                        className="m-input h-9 text-xs"
                        placeholder="ملاحظة المراجعة للكابتن..."
                      />

                      <div className="flex flex-wrap items-center gap-2">
                        <button onClick={() => setDocPreviewCap(a)} className="h-9 px-3 rounded-xl m-surface-2 border text-[11px] font-black inline-flex items-center gap-1">
                          <Eye className="w-3.5 h-3.5 text-[#D4AF37]" /> المستندات
                        </button>
                        <select
                          value={a.status}
                          disabled={busy}
                          onChange={(e) => handleReviewCaptain(a, e.target.value as OnboardingStatus)}
                          className="m-input h-9 text-xs flex-1 min-w-[140px]"
                        >
                          {ONBOARDING_OPTIONS.map((st) => (
                            <option key={st} value={st}>{ONBOARDING_STATUS_LABELS[st]}</option>
                          ))}
                        </select>
                      </div>

                      {!a.registrationFeePaid ? (
                        <div className="flex items-center gap-2 pt-1 border-t border-[var(--m-border)]">
                          <input
                            value={feeRefs[a.id] || ''}
                            onChange={(e) => setFeeRefs((prev) => ({ ...prev, [a.id]: e.target.value }))}
                            className="m-input h-9 text-xs font-mono flex-1"
                            placeholder="مرجع سداد 100 ₪ (اختياري)"
                          />
                          <button
                            disabled={busy}
                            onClick={() => handleCollectCaptainFee(a)}
                            className="h-9 px-3.5 rounded-xl gold-btn text-[11px] font-black whitespace-nowrap"
                          >
                            تحصيل {formatMoney(settings.captainRegistrationFee ?? 100)}
                          </button>
                        </div>
                      ) : (
                        <p className="text-[11px] font-black text-emerald-700 dark:text-emerald-400 pt-1 border-t border-[var(--m-border)]">
                          <CheckCircle2 className="w-3.5 h-3.5 inline ml-1" />
                          تم تحصيل رسوم التسجيل لمرة واحدة ({a.registrationFeeRef || 'موثق'})
                        </p>
                      )}
                    </div>
                  );
                })}
                {filteredCapApps.length === 0 && (
                  <div className="m-card col-span-full text-center py-10 m-muted font-bold text-xs">لا توجد طلبات كباتن.</div>
                )}
              </div>
            </div>
          )}

          {/* 4. MERCHANT APPROVALS & APPROVED MERCHANTS */}
          {tab === 'merchants' && (
            <div className="space-y-5">
              <div className="m-card flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-black">طلبات اعتماد المنشآت ({merchantApps.length})</h2>
                  <p className="text-[11px] m-muted">مراجعة الهوية والتراخيص وتحصيل رسوم {formatMoney(settings.merchantRegistrationFee ?? 50)} لمرة واحدة.</p>
                </div>
                <input value={merSearch} onChange={(e) => setMerSearch(e.target.value)} className="m-input w-64 h-10" placeholder="بحث باسم المطعم أو المالك..." />
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {filteredMerApps.map((a) => (
                  <div key={a.id} className="m-card space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {a.logoUrl ? (
                          <img src={a.logoUrl} alt={a.businessName} className="w-11 h-11 rounded-xl object-cover border border-[#D4AF37] shrink-0" />
                        ) : (
                          <div className="w-11 h-11 rounded-xl m-surface-2 border flex items-center justify-center shrink-0">
                            <Store className="w-5 h-5 text-[#D4AF37]" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-black truncate">{a.businessName}</p>
                          <p className="text-[11px] m-muted truncate">{a.ownerFullName || '—'} · <span className="font-mono" dir="ltr">{a.phone}</span></p>
                        </div>
                      </div>
                      <GenericStatusText status={a.status} variant="adaptive" />
                    </div>

                    <div className="grid grid-cols-2 gap-2 m-surface-2 rounded-xl p-2.5 text-[11px]">
                      <p><span className="m-muted font-bold">العنوان:</span> {a.address}</p>
                      <p><span className="m-muted font-bold">الدوام:</span> {a.workingHours || '—'}</p>
                      <p><span className="m-muted font-bold">الحد الأدنى:</span> {formatMoney(a.minOrderAmount ?? 0)}</p>
                      <p><span className="m-muted font-bold">الرسوم:</span> <span className={a.registrationFeePaid ? 'text-emerald-600 dark:text-emerald-400 font-black' : 'text-amber-600 dark:text-amber-300 font-black'}>{a.registrationFeePaid ? 'مدفوعة ✓' : 'غير مدفوعة'}</span></p>
                    </div>

                    <input
                      value={appNotes[a.id] ?? a.reviewNote ?? ''}
                      onChange={(e) => setAppNotes((prev) => ({ ...prev, [a.id]: e.target.value }))}
                      className="m-input h-9 text-xs"
                      placeholder="ملاحظة المراجعة للمنشأة..."
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <button onClick={() => setDocPreviewMer(a)} className="h-9 px-3 rounded-xl m-surface-2 border text-[11px] font-black inline-flex items-center gap-1">
                        <Eye className="w-3.5 h-3.5 text-[#D4AF37]" /> المستندات
                      </button>
                      <select
                        value={a.status}
                        disabled={busy}
                        onChange={(e) => handleReviewMerchant(a, e.target.value as OnboardingStatus)}
                        className="m-input h-9 text-xs flex-1 min-w-[140px]"
                      >
                        {ONBOARDING_OPTIONS.map((st) => (
                          <option key={st} value={st}>{ONBOARDING_STATUS_LABELS[st]}</option>
                        ))}
                      </select>
                    </div>

                    {!a.registrationFeePaid ? (
                      <div className="flex items-center gap-2 pt-1 border-t border-[var(--m-border)]">
                        <input
                          value={feeRefs[a.id] || ''}
                          onChange={(e) => setFeeRefs((prev) => ({ ...prev, [a.id]: e.target.value }))}
                          className="m-input h-9 text-xs font-mono flex-1"
                          placeholder="مرجع سداد 50 ₪ (اختياري)"
                        />
                        <button
                          disabled={busy}
                          onClick={() => handleCollectMerchantFee(a)}
                          className="h-9 px-3.5 rounded-xl gold-btn text-[11px] font-black whitespace-nowrap"
                        >
                          تحصيل {formatMoney(settings.merchantRegistrationFee ?? 50)}
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] font-black text-emerald-700 dark:text-emerald-400 pt-1 border-t border-[var(--m-border)]">
                        <CheckCircle2 className="w-3.5 h-3.5 inline ml-1" />
                        تم تحصيل رسوم المنشأة لمرة واحدة ({a.registrationFeeRef || 'موثق'})
                      </p>
                    )}
                  </div>
                ))}
                {filteredMerApps.length === 0 && (
                  <div className="m-card col-span-full text-center py-10 m-muted font-bold text-xs">لا توجد طلبات منشآت.</div>
                )}
              </div>

              {/* Approved Merchants Commission Editor */}
              {merchants.length > 0 && (
                <div className="m-card space-y-3">
                  <h3 className="text-sm font-black">المنشآت المعتمدة وتعديل العمولة ({merchants.length})</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {merchants.map((m) => (
                      <div key={m.id} className="m-surface-2 border rounded-xl p-3 text-xs space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black truncate">{m.name}</span>
                          <span className={`font-black text-[10px] ${m.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                            {m.isActive ? 'مفتوح' : 'مغلق'}
                          </span>
                        </div>
                        <p className="m-muted text-[11px]">{m.zoneName} · {m.phone}</p>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            max="50"
                            value={commissionEdits[m.id] ?? String(m.commissionPct)}
                            onChange={(e) => setCommissionEdits((prev) => ({ ...prev, [m.id]: e.target.value }))}
                            className="m-input h-8 text-xs tabular-nums w-20"
                          />
                          <span className="text-[11px] font-bold">% عمولة</span>
                          <button
                            onClick={async () => {
                              const pct = Number(commissionEdits[m.id] ?? m.commissionPct);
                              await updateDoc(doc(db, 'merchants', m.id), { commissionPct: pct, updatedAt: new Date().toISOString() });
                              await loadAll();
                              showToast('تم تحديث نسبة العمولة.', 'success');
                            }}
                            className="mr-auto h-8 px-3 rounded-lg navy-btn text-[11px] font-black"
                          >
                            حفظ
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {/* Approved Merchants Products & Prices Management */}
              <AdminProductsPanel merchants={merchants} />
            </div>
          )}

          {/* 5. INDEPENDENT WALLETS */}
          {tab === 'wallets' && (
            <div className="space-y-4">
              <div className="m-card flex items-center gap-2.5 text-xs border border-emerald-500/35 bg-emerald-500/8">
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <p className="font-bold leading-relaxed">
                  كل مواطن وكابتن ومطعم/متجر يملك محفظة رقمية خاصة ومعزولة تماماً برقم معرّف مستقل. قواعد الأمان في قاعدة البيانات تمنع أي مستخدم من الاطلاع على رصيد أو حركات محفظة أي مستخدم آخر؛ هذا العرض مقتصر على الإدارة المعتمدة فقط.
                </p>
              </div>
              {companyWallet && (
                <div className="m-promo-banner grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
                  <div className="md:col-span-2">
                    <p className="text-xs font-bold text-[#F5DE8A]">المحفظة المركزية لشركة مِرسال</p>
                    <p className="text-3xl font-black text-[#F5DE8A] tabular-nums mt-1">{formatMoney(companyWallet.balance)}</p>
                  </div>
                  <div className="rounded-xl bg-white/10 p-3 text-center">
                    <p className="text-[10px] text-slate-200 font-bold">إجمالي الوارد</p>
                    <p className="text-sm font-black text-emerald-300 tabular-nums mt-0.5">{formatMoney(companyWallet.totalCredited)}</p>
                  </div>
                  <div className="rounded-xl bg-white/10 p-3 text-center">
                    <p className="text-[10px] text-slate-200 font-bold">إجمالي الصادر</p>
                    <p className="text-sm font-black text-rose-300 tabular-nums mt-0.5">{formatMoney(companyWallet.totalDebited)}</p>
                  </div>
                </div>
              )}

              {/* Independent Wallet Totals Per Entity Type */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="m-card py-3">
                  <p className="text-[10px] font-bold m-muted">محافظ المواطنين الشخصية ({walletTotalsByType.citizen.count})</p>
                  <p className="text-lg font-black tabular-nums mt-0.5">{formatMoney(walletTotalsByType.citizen.balance)}</p>
                </div>
                <div className="m-card py-3">
                  <p className="text-[10px] font-bold m-muted">محافظ الكباتن المستقلة ({walletTotalsByType.captain.count})</p>
                  <p className="text-lg font-black text-sky-600 dark:text-sky-400 tabular-nums mt-0.5">{formatMoney(walletTotalsByType.captain.balance)}</p>
                </div>
                <div className="m-card py-3">
                  <p className="text-[10px] font-bold m-muted">محافظ المطاعم والمتاجر ({walletTotalsByType.merchant.count})</p>
                  <p className="text-lg font-black text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums mt-0.5">{formatMoney(walletTotalsByType.merchant.balance)}</p>
                </div>
                <div className="m-card py-3">
                  <p className="text-[10px] font-bold m-muted">إجمالي المحافظ المنفصلة</p>
                  <p className="text-lg font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">{wallets.length}</p>
                </div>
              </div>

              <div className="m-card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <input value={walletSearch} onChange={(e) => setWalletSearch(e.target.value)} className="m-input w-72 h-10" placeholder="بحث باسم صاحب المحفظة أو الهاتف أو المعرف..." />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const created = await adminProvisionMissingEntityWallets(captains, merchants);
                          await loadAll();
                          showToast(
                            created > 0
                              ? `تم إنشاء ${created} محفظة مستقلة جديدة للكباتن/المتاجر.`
                              : 'جميع الكباتن والمنشآت المعتمدة لديها محافظ مستقلة بالفعل.',
                            'success',
                          );
                        } catch (err) {
                          showToast(extractFriendlyError(err), 'error');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="h-10 px-3.5 rounded-xl navy-btn text-xs font-black inline-flex items-center gap-1.5"
                    >
                      <WalletIcon className="w-3.5 h-3.5" />
                      إنشاء المحافظ المستقلة الناقصة
                    </button>
                    <button onClick={exportWalletsCsv} className="h-10 px-4 rounded-xl gold-btn text-xs font-black inline-flex items-center gap-1.5">
                      <Download className="w-3.5 h-3.5" /> تصدير CSV
                    </button>
                  </div>
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {[
                    { id: 'all', label: `الكل (${wallets.length})` },
                    { id: 'citizen', label: `المواطنون (${walletTotalsByType.citizen.count})` },
                    { id: 'captain', label: `الكباتن (${walletTotalsByType.captain.count})` },
                    { id: 'merchant', label: `المطاعم والمتاجر (${walletTotalsByType.merchant.count})` },
                    { id: 'company', label: `الشركة (${walletTotalsByType.company.count})` },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setWalletTypeFilter(f.id as typeof walletTypeFilter)}
                      className={`m-chip text-[11px] py-1 px-3 ${walletTypeFilter === f.id ? 'm-chip-active' : ''}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="m-card p-0 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="m-surface-2 border-b border-[var(--m-border)] font-black">
                      <tr>
                        <th className="px-4 py-3 text-right">صاحب المحفظة</th>
                        <th className="px-4 py-3 text-right">النوع</th>
                        <th className="px-4 py-3 text-left">المتاح</th>
                        <th className="px-4 py-3 text-left">المحجوز</th>
                        <th className="px-4 py-3 text-left">المعلق</th>
                        <th className="px-4 py-3 text-right">الحالة</th>
                        <th className="px-4 py-3 text-right">تحكم</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--m-border)]">
                      {filteredWallets.map((w) => (
                        <tr key={w.id} className="hover:bg-[var(--m-surface-2)]/50">
                          <td className="px-4 py-3">
                            <p className="font-black">{w.ownerName}</p>
                            <p className="font-mono text-[10px] m-muted" dir="ltr">{w.ownerPhone || w.id} · {w.id}</p>
                          </td>
                          <td className="px-4 py-3 font-black">
                            {w.walletType === 'citizen'
                              ? 'مواطن (شخصية)'
                              : w.walletType === 'captain'
                                ? 'كابتن (مستقلة)'
                                : w.walletType === 'merchant'
                                  ? 'مطعم / متجر'
                                  : 'الشركة'}
                          </td>
                          <td className="px-4 py-3 text-left font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">{formatMoney(w.balance)}</td>
                          <td className="px-4 py-3 text-left font-mono font-bold text-sky-600 dark:text-sky-400 tabular-nums">{formatMoney(w.reservedBalance ?? 0)}</td>
                          <td className="px-4 py-3 text-left font-mono font-bold text-amber-600 dark:text-amber-300 tabular-nums">{formatMoney(w.pendingBalance ?? 0)}</td>
                          <td className="px-4 py-3">
                            <span className={`font-black ${w.isSuspended ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                              {w.isSuspended ? 'موقوفة' : 'نشطة'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2 font-black">
                              <button onClick={() => setInspectWallet(w)} className="text-[#9F7C33] dark:text-[#F5DE8A] hover:underline">فحص</button>
                              {w.id !== 'company' && (
                                <button
                                  onClick={() => {
                                    setSuspendTarget(w);
                                    setSuspendReason(w.suspendReason || '');
                                  }}
                                  className={w.isSuspended ? 'text-emerald-600 hover:underline' : 'text-rose-600 hover:underline'}
                                >
                                  {w.isSuspended ? 'تفعيل' : 'تعليق'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 6. DOUBLE-ENTRY LEDGER */}
          {tab === 'ledger' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="m-card py-3">
                  <p className="text-[10px] font-bold m-muted">إجمالي الدائن (Credit)</p>
                  <p className="text-lg font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">{formatMoney(ledgerSummary.totalCredit)}</p>
                </div>
                <div className="m-card py-3">
                  <p className="text-[10px] font-bold m-muted">إجمالي المدين (Debit)</p>
                  <p className="text-lg font-black text-rose-600 dark:text-rose-400 tabular-nums mt-0.5">{formatMoney(ledgerSummary.totalDebit)}</p>
                </div>
                <div className="m-card py-3">
                  <p className="text-[10px] font-bold m-muted">صافي الحركة</p>
                  <p className="text-lg font-black text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums mt-0.5">{formatMoney(ledgerSummary.net)}</p>
                </div>
                <div className="m-card py-3">
                  <p className="text-[10px] font-bold m-muted">القيود / العكسية</p>
                  <p className="text-lg font-black tabular-nums mt-0.5">{walletTxs.length} / {ledgerSummary.reversals}</p>
                </div>
              </div>

              <div className="m-card flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap gap-2 flex-1 min-w-[240px]">
                  <input value={ledgerSearch} onChange={(e) => setLedgerSearch(e.target.value)} className="m-input h-10 w-56" placeholder="بحث بالمرجع أو الوصف..." />
                  <select value={ledgerTypeFilter} onChange={(e) => setLedgerTypeFilter(e.target.value)} className="m-input h-10 w-44">
                    <option value="all">كل الأنواع</option>
                    {Object.entries(WALLET_TX_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  <select value={ledgerSideFilter} onChange={(e) => setLedgerSideFilter(e.target.value as typeof ledgerSideFilter)} className="m-input h-10 w-36">
                    <option value="all">مدين + دائن</option>
                    <option value="credit">دائن فقط</option>
                    <option value="debit">مدين فقط</option>
                  </select>
                </div>
                <button onClick={exportLedgerCsv} className="h-10 px-4 rounded-xl gold-btn text-xs font-black inline-flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5" /> تصدير CSV
                </button>
              </div>

              <div className="m-card p-0 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="m-surface-2 border-b border-[var(--m-border)] font-black">
                      <tr>
                        <th className="px-3 py-3 text-right">المرجع</th>
                        <th className="px-3 py-3 text-right">النوع والجانب</th>
                        <th className="px-3 py-3 text-left">المبلغ</th>
                        <th className="px-3 py-3 text-left">قبل ← بعد</th>
                        <th className="px-3 py-3 text-right">الوصف / PairID</th>
                        <th className="px-3 py-3 text-right">التاريخ</th>
                        <th className="px-3 py-3 text-right">تصحيح</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--m-border)]">
                      {filteredLedger.map((t) => {
                        const isCredit = t.entrySide
                          ? t.entrySide === 'credit'
                          : ['topup', 'transfer_in', 'order_earning', 'company_commission', 'merchant_payout', 'refund', 'release', 'registration_fee'].includes(t.type);
                        return (
                          <tr key={t.id} className="hover:bg-[var(--m-surface-2)]/50">
                            <td className="px-3 py-2.5 font-mono font-bold text-[#9F7C33] dark:text-[#F5DE8A]">
                              {t.referenceCode}
                              {t.reversalOfTxId && <span className="block text-[9px] text-rose-500">عكس لقيد</span>}
                            </td>
                            <td className="px-3 py-2.5">
                              <span className="font-bold block">{WALLET_TX_LABELS[t.type] || t.type}</span>
                              <span className={`text-[10px] font-black ${isCredit ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                {isCredit ? 'دائن Credit' : 'مدين Debit'}
                              </span>
                            </td>
                            <td className={`px-3 py-2.5 text-left font-mono font-black tabular-nums ${isCredit ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                              {isCredit ? '+' : '-'}{formatMoney(t.amount)}
                            </td>
                            <td className="px-3 py-2.5 text-left font-mono text-[11px] m-muted tabular-nums">
                              {t.balanceBefore.toFixed(2)} ← {t.balanceAfter.toFixed(2)}
                            </td>
                            <td className="px-3 py-2.5 max-w-[260px]">
                              <p className="truncate font-bold">{t.description}</p>
                              <p className="font-mono text-[10px] m-muted truncate">{t.pairId || t.walletId}</p>
                            </td>
                            <td className="px-3 py-2.5 text-[10px] m-muted whitespace-nowrap">{formatDateTime(t.createdAt)}</td>
                            <td className="px-3 py-2.5">
                              {t.type !== 'reversal' && (
                                <button
                                  onClick={() => {
                                    setReversalTarget(t);
                                    setReversalReason('');
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[10px] font-black inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <RotateCcw className="w-3 h-3" /> قيد عكسي
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {filteredLedger.length === 0 && (
                        <tr><td colSpan={7} className="px-4 py-10 text-center m-muted font-bold">لا توجد قيود مالية مطابقة.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 7. TOP-UPS & WITHDRAWALS */}
          {tab === 'finance' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="m-card space-y-3">
                  <h3 className="text-sm font-black">طلبات الشحن اليدوي ({topups.length})</h3>
                  {topups.length === 0 ? (
                    <p className="text-xs m-muted py-6 text-center">لا توجد طلبات شحن.</p>
                  ) : (
                    topups.map((t) => (
                      <div key={t.id} className="m-surface-2 border rounded-xl p-3 text-xs space-y-2">
                        <div className="flex justify-between gap-2">
                          <span className="font-black">{t.userName} · <span className="font-mono text-[#9F7C33] dark:text-[#F5DE8A]">{formatMoney(t.amount)}</span></span>
                          <GenericStatusText status={t.status} variant="adaptive" />
                        </div>
                        <p className="font-mono text-[11px] m-muted">المرجع: {t.referenceNumber} · {t.paymentMethod}</p>
                        {t.receiptNote && <p className="text-[11px]">{t.receiptNote}</p>}
                        {t.receiptImageUrl && (
                          <button
                            onClick={() => setReceiptPreview(t)}
                            className="h-8 px-3 rounded-lg m-gold-soft border border-[#D4AF37]/40 text-[#9F7C33] dark:text-[#F5DE8A] text-[11px] font-black inline-flex items-center gap-1"
                          >
                            <FileImage className="w-3.5 h-3.5" /> معاينة صورة الإيصال
                          </button>
                        )}
                        {t.status === 'pending' && (
                          <div className="space-y-2 pt-1 border-t border-[var(--m-border)]">
                            <input
                              value={topupNotes[t.id] || ''}
                              onChange={(e) => setTopupNotes((prev) => ({ ...prev, [t.id]: e.target.value }))}
                              className="m-input h-9 text-xs"
                              placeholder="ملاحظة المراجعة (اختياري)..."
                            />
                            <div className="flex gap-2">
                              <button
                                disabled={busy}
                                onClick={async () => {
                                  await reviewTopupRequest(t, 'approved', topupNotes[t.id] || 'تم التحقق من الإيصال');
                                  await loadAll();
                                  showToast('تم اعتماد الشحن وإيداع الرصيد.', 'success');
                                }}
                                className="flex-1 h-9 rounded-xl gold-btn text-[11px] font-black"
                              >
                                اعتماد وإيداع
                              </button>
                              <button
                                disabled={busy}
                                onClick={async () => {
                                  await reviewTopupRequest(t, 'rejected', topupNotes[t.id] || 'المرجع أو الإيصال غير مطابق');
                                  await loadAll();
                                  showToast('تم رفض طلب الشحن.', 'info');
                                }}
                                className="flex-1 h-9 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[11px] font-black"
                              >
                                رفض
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div className="m-card space-y-3">
                  <h3 className="text-sm font-black">طلبات السحب والحجز المالي ({withdrawals.length})</h3>
                  {withdrawals.length === 0 ? (
                    <p className="text-xs m-muted py-6 text-center">لا توجد طلبات سحب.</p>
                  ) : (
                    withdrawals.map((w) => {
                      const closed = ['completed', 'rejected', 'cancelled'].includes(w.status);
                      return (
                        <div key={w.id} className="m-surface-2 border rounded-xl p-3 text-xs space-y-2">
                          <div className="flex justify-between gap-2">
                            <span className="font-black">{w.userName} · <span className="font-mono text-[#9F7C33] dark:text-[#F5DE8A]">{formatMoney(w.amount)}</span></span>
                            <GenericStatusText status={w.status} variant="adaptive" />
                          </div>
                          <p className="text-[11px] m-muted">{w.payoutMethod} · {w.accountDetails}</p>
                          {w.reservedFromBalance && !closed && (
                            <p className="text-[10px] font-black text-sky-600 dark:text-sky-400">
                              المبلغ محجوز من الرصيد المتاح — الرفض أو الإلغاء يفك الحجز تلقائياً.
                            </p>
                          )}
                          {w.payoutReference && (
                            <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">مرجع الصرف: {w.payoutReference}</p>
                          )}
                          {!closed && (
                            <div className="space-y-2 pt-1 border-t border-[var(--m-border)]">
                              <input
                                value={withdrawalRefs[w.id] || ''}
                                onChange={(e) => setWithdrawalRefs((prev) => ({ ...prev, [w.id]: e.target.value }))}
                                className="m-input h-9 text-xs font-mono"
                                placeholder="مرجع الحوالة أو الإيصال عند الصرف..."
                              />
                              <input
                                value={withdrawalNotes[w.id] || ''}
                                onChange={(e) => setWithdrawalNotes((prev) => ({ ...prev, [w.id]: e.target.value }))}
                                className="m-input h-9 text-xs"
                                placeholder="ملاحظة المراجعة..."
                              />
                              <select
                                value={w.status}
                                disabled={busy}
                                onChange={async (e) => {
                                  const nextSt = e.target.value as WithdrawalStatus;
                                  await reviewWithdrawalRequest(w, nextSt, withdrawalNotes[w.id] || '', withdrawalRefs[w.id] || '');
                                  await loadAll();
                                  showToast(`تم تحديث حالة السحب إلى: ${WITHDRAWAL_STATUS_LABELS[nextSt]}`, 'success');
                                }}
                                className="m-input h-9 text-xs"
                              >
                                {WITHDRAWAL_OPTIONS.map((st) => (
                                  <option key={st} value={st}>{WITHDRAWAL_STATUS_LABELS[st]}</option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="m-card space-y-3">
                <h3 className="text-sm font-black">حالة محولات الدفع الإلكتروني</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {PAYMENT_ADAPTERS.map((ad) => (
                    <div key={ad.provider} className="m-surface-2 border rounded-xl p-3.5 text-xs space-y-1">
                      <p className="font-black">{ad.nameAr}</p>
                      <p className={`text-[11px] font-bold ${ad.mode === 'awaiting_credentials' ? 'text-amber-600 dark:text-amber-300' : 'text-emerald-600 dark:text-emerald-400'}`}>{ad.statusLabel}</p>
                      <p className="text-[11px] m-muted leading-relaxed">{ad.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 8. USERS & PHONE BANS */}
          {tab === 'users' && (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
              <div className="xl:col-span-2 m-card p-0 overflow-hidden">
                <div className="p-3.5 border-b border-[var(--m-border)] flex flex-wrap gap-2">
                  <input value={userSearch} onChange={(e) => setUserSearch(e.target.value)} className="m-input h-10 w-60" placeholder="بحث بالاسم أو الهاتف أو البريد..." />
                  <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="m-input h-10 w-36">
                    <option value="all">كل الأدوار</option>
                    <option value="citizen">مواطن</option>
                    <option value="captain">كابتن</option>
                    <option value="merchant">تاجر</option>
                    <option value="admin">مدير</option>
                  </select>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="m-surface-2 border-b border-[var(--m-border)] font-black">
                      <tr>
                        <th className="px-4 py-3 text-right">المستخدم</th>
                        <th className="px-4 py-3 text-right">الهاتف</th>
                        <th className="px-4 py-3 text-right">الدور</th>
                        <th className="px-4 py-3 text-right">الحالة</th>
                        <th className="px-4 py-3 text-right">إجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--m-border)]">
                      {filteredUsers.map((u) => (
                        <tr key={u.uid}>
                          <td className="px-4 py-3">
                            <p className="font-black">{u.fullName}</p>
                            <p className="font-mono text-[10px] m-muted">{u.email}</p>
                          </td>
                          <td className="px-4 py-3 font-mono" dir="ltr">{u.phone || '—'}</td>
                          <td className="px-4 py-3">
                            <select
                              value={u.role}
                              onChange={async (e) => {
                                const nextRole = e.target.value as Profile['role'];
                                await adminUpdateUserRole(u.uid, nextRole, u.status, nextRole === 'captain' ? true : u.captainApproved);
                                await loadAll();
                                showToast('تم تحديث دور المستخدم.', 'success');
                              }}
                              className="m-input h-8 text-xs w-28"
                            >
                              <option value="citizen">citizen</option>
                              <option value="captain">captain</option>
                              <option value="merchant">merchant</option>
                              <option value="admin">admin</option>
                            </select>
                          </td>
                          <td className="px-4 py-3"><GenericStatusText status={u.isBanned ? 'suspended' : u.status} variant="adaptive" /></td>
                          <td className="px-4 py-3 font-black flex items-center gap-2">
                            <button onClick={() => setCustomer360(u)} className="text-[#9F7C33] dark:text-[#F5DE8A] hover:underline inline-flex items-center gap-1">
                              <Eye className="w-3 h-3" /> 360°
                            </button>
                            {u.phone && !u.isBanned && (
                              <button onClick={() => { setBanPhoneInput(u.phone); setBanUid(u.uid); }} className="text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1">
                                <Ban className="w-3 h-3" /> حظر
                              </button>
                            )}
                            {u.isBanned && u.phone && (
                              <button onClick={async () => { await adminUnbanPhone(u.phone, u.uid); await loadAll(); showToast('تم فك الحظر.', 'success'); }} className="text-emerald-600 hover:underline">
                                فك الحظر
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-4">
                <form onSubmit={handleBanSubmit} className="m-card space-y-3">
                  <h3 className="text-sm font-black text-rose-600 dark:text-rose-400">حظر رقم هاتف</h3>
                  <input value={banPhoneInput} onChange={(e) => setBanPhoneInput(e.target.value)} className="m-input font-mono" dir="ltr" placeholder="059xxxxxxx" required />
                  <textarea value={banReason} onChange={(e) => setBanReason(e.target.value)} rows={2} className="m-textarea text-xs" placeholder="سبب الحظر (إلزامي)" required />
                  <label className="flex items-center gap-2 text-xs font-bold">
                    <input type="checkbox" checked={banPermanent} onChange={(e) => setBanPermanent(e.target.checked)} className="accent-rose-500" />
                    حظر دائم
                  </label>
                  {!banPermanent && <input type="date" value={banExpires} onChange={(e) => setBanExpires(e.target.value)} className="m-input text-xs" required />}
                  <button disabled={busy} className="w-full h-10 rounded-xl bg-rose-600 text-white text-xs font-black">تطبيق الحظر</button>
                </form>

                <div className="m-card space-y-2">
                  <h4 className="text-xs font-black">الأرقام المحظورة ({blockedPhones.length})</h4>
                  {blockedPhones.length === 0 ? (
                    <p className="text-xs m-muted">لا توجد أرقام محظورة.</p>
                  ) : (
                    blockedPhones.map((b) => (
                      <div key={b.phone} className="flex items-center justify-between text-xs border-b border-[var(--m-border)] pb-2 last:border-0">
                        <div>
                          <p className="font-mono font-bold text-rose-500" dir="ltr">{b.phone}</p>
                          <p className="m-muted text-[11px]">{b.reason}</p>
                        </div>
                        <button onClick={async () => { await adminUnbanPhone(b.phone); await loadAll(); showToast('تم فك الحظر.', 'success'); }} className="text-emerald-600 font-black">فك</button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 9. ZONES, FEES, LIMITS & COUPONS */}
          {tab === 'settings' && (
            <div className="space-y-5">
              <form onSubmit={handleSaveSettings} className="m-card space-y-4">
                <h3 className="text-sm font-black">إعدادات الرسوم والتسعير والحدود المالية</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block font-bold mb-1">رسوم تسجيل الكابتن (₪)</label>
                    <input type="number" min="0" value={settingsDraft.captainRegistrationFee ?? 100} onChange={(e) => setSettingsDraft({ ...settingsDraft, captainRegistrationFee: Number(e.target.value) })} className="m-input tabular-nums" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">رسوم تسجيل المنشأة (₪)</label>
                    <input type="number" min="0" value={settingsDraft.merchantRegistrationFee ?? 50} onChange={(e) => setSettingsDraft({ ...settingsDraft, merchantRegistrationFee: Number(e.target.value) })} className="m-input tabular-nums" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">الحد الأدنى للسحب (₪)</label>
                    <input type="number" min="0" value={settingsDraft.minWithdrawalAmount ?? 20} onChange={(e) => setSettingsDraft({ ...settingsDraft, minWithdrawalAmount: Number(e.target.value) })} className="m-input tabular-nums" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">الحد الأقصى للسحب (₪)</label>
                    <input type="number" min="0" value={settingsDraft.maxWithdrawalAmount ?? 5000} onChange={(e) => setSettingsDraft({ ...settingsDraft, maxWithdrawalAmount: Number(e.target.value) })} className="m-input tabular-nums" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">الحد الأدنى للتوصيل (₪)</label>
                    <input type="number" step="0.5" value={settingsDraft.minDeliveryFee} onChange={(e) => setSettingsDraft({ ...settingsDraft, minDeliveryFee: Number(e.target.value) })} className="m-input tabular-nums" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">المسافة المشمولة (كم)</label>
                    <input type="number" step="0.5" value={settingsDraft.includedKm} onChange={(e) => setSettingsDraft({ ...settingsDraft, includedKm: Number(e.target.value) })} className="m-input tabular-nums" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">سعر الكم الإضافي (₪)</label>
                    <input type="number" step="0.1" value={settingsDraft.extraKmRate} onChange={(e) => setSettingsDraft({ ...settingsDraft, extraKmRate: Number(e.target.value) })} className="m-input tabular-nums" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">عمولة المنصة (%)</label>
                    <input type="number" value={settingsDraft.companySharePct} onChange={(e) => { const c = Number(e.target.value); setSettingsDraft({ ...settingsDraft, companySharePct: c, captainSharePct: Math.max(0, 100 - c) }); }} className="m-input tabular-nums" />
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 text-xs font-bold">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={settingsDraft.transfersEnabled ?? true} onChange={(e) => setSettingsDraft({ ...settingsDraft, transfersEnabled: e.target.checked })} className="accent-[#D4AF37]" /> تفعيل التحويل بين المحافظ</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={settingsDraft.topupsEnabled ?? true} onChange={(e) => setSettingsDraft({ ...settingsDraft, topupsEnabled: e.target.checked })} className="accent-[#D4AF37]" /> تفعيل طلبات الشحن</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={settingsDraft.cashEnabled} onChange={(e) => setSettingsDraft({ ...settingsDraft, cashEnabled: e.target.checked })} className="accent-[#D4AF37]" /> الدفع النقدي</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={settingsDraft.registrationOpen} onChange={(e) => setSettingsDraft({ ...settingsDraft, registrationOpen: e.target.checked })} className="accent-[#D4AF37]" /> فتح التسجيل</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={settingsDraft.maintenanceMode} onChange={(e) => setSettingsDraft({ ...settingsDraft, maintenanceMode: e.target.checked })} className="accent-rose-500" /> وضع الصيانة</label>
                </div>
                <button disabled={busy} className="h-10 px-6 rounded-xl gold-btn text-xs font-black">حفظ إعدادات المنصة</button>
              </form>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="m-card space-y-3">
                  <h3 className="text-sm font-black">مناطق التوصيل ({zones.length})</h3>
                  <form onSubmit={handleAddZone} className="grid grid-cols-3 gap-2">
                    <input value={newZoneName} onChange={(e) => setNewZoneName(e.target.value)} className="m-input h-9 text-xs" placeholder="اسم المنطقة" required />
                    <input type="number" step="0.5" value={newZoneFee} onChange={(e) => setNewZoneFee(e.target.value)} className="m-input h-9 text-xs tabular-nums" placeholder="السعر" required />
                    <button disabled={busy} className="h-9 rounded-xl gold-btn text-xs font-black">إضافة منطقة</button>
                  </form>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto">
                    {zones.map((z) => (
                      <div key={z.id} className="m-surface-2 border rounded-xl p-2.5 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-black">{z.nameAr}</p>
                          <p className="text-[10px] m-muted tabular-nums">{formatMoney(z.baseFee)} · {z.includedKm} كم</p>
                        </div>
                        <button
                          onClick={async () => {
                            await adminSaveZone({ ...z, isActive: !z.isActive });
                            await refreshPublicConfig();
                            showToast(`تم تحديث منطقة ${z.nameAr}.`, 'success');
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-black border ${z.isActive ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400' : 'm-muted'}`}
                        >
                          {z.isActive ? 'مفعّلة' : 'موقوفة'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="m-card space-y-3">
                  <h3 className="text-sm font-black">كوبونات الخصم ({coupons.length})</h3>
                  <form onSubmit={handleCreateCoupon} className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input value={cCode} onChange={(e) => setCCode(e.target.value)} className="m-input h-9 text-xs font-mono" placeholder="MERSAL2027" required />
                      <select value={cType} onChange={(e) => setCType(e.target.value as 'fixed' | 'percent')} className="m-input h-9 text-xs">
                        <option value="fixed">مبلغ ثابت (₪)</option>
                        <option value="percent">نسبة (%)</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      <input type="number" value={cVal} onChange={(e) => setCVal(e.target.value)} className="m-input h-9 text-xs tabular-nums" placeholder="القيمة" />
                      <input type="number" value={cMin} onChange={(e) => setCMin(e.target.value)} className="m-input h-9 text-xs tabular-nums" placeholder="الأدنى" />
                      <input type="number" value={cMax} onChange={(e) => setCMax(e.target.value)} className="m-input h-9 text-xs tabular-nums" placeholder="الحد" />
                      <button disabled={busy} className="h-9 rounded-xl gold-btn text-xs font-black">حفظ</button>
                    </div>
                  </form>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto">
                    {coupons.map((c) => (
                      <div key={c.id} className="flex justify-between text-xs m-surface-2 rounded-xl px-3 py-2">
                        <span className="font-mono font-black text-[#9F7C33] dark:text-[#F5DE8A]">{c.code}</span>
                        <span className="tabular-nums font-bold">{c.discountValue}{c.discountType === 'percent' ? '%' : ' ₪'} · {c.usedCount}/{c.maxUses}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 10. SUPPORT & AUDIT LOGS */}
          {tab === 'support' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <div className="m-card space-y-3">
                <h3 className="text-sm font-black">تذاكر الدعم والشكاوى ({tickets.length})</h3>
                <div className="space-y-2.5 max-h-[540px] overflow-y-auto">
                  {tickets.length === 0 ? (
                    <p className="text-xs m-muted py-6 text-center">لا توجد تذاكر حالياً.</p>
                  ) : (
                    tickets.map((t) => (
                      <div key={t.id} className="m-surface-2 border rounded-xl p-3 text-xs space-y-2">
                        <div className="flex justify-between gap-2">
                          <span className="font-black">{t.subject} — {t.userName}</span>
                          <GenericStatusText status={t.status} variant="adaptive" />
                        </div>
                        <p className="leading-relaxed">{t.message}</p>
                        <div className="flex gap-2">
                          <input
                            value={replies[t.id] || ''}
                            onChange={(e) => setReplies((prev) => ({ ...prev, [t.id]: e.target.value }))}
                            className="m-input h-9 text-xs flex-1"
                            placeholder="رد الإدارة..."
                          />
                          <button
                            onClick={async () => {
                              const msg = replies[t.id] || '';
                              if (!msg.trim()) return;
                              await adminReplyTicket(t, 'resolved', msg);
                              await loadAll();
                              showToast('تم إرسال الرد وإغلاق التذكرة.', 'success');
                            }}
                            className="h-9 px-3 rounded-xl gold-btn text-[11px] font-black whitespace-nowrap"
                          >
                            رد وحل
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="m-card space-y-3">
                <h3 className="text-sm font-black">سجل التدقيق الأمني والمالي ({auditLogs.length})</h3>
                <div className="space-y-2 max-h-[540px] overflow-y-auto">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="border-b border-[var(--m-border)] pb-2 last:border-0 text-xs space-y-0.5">
                      <p className="font-black text-[#9F7C33] dark:text-[#F5DE8A]">{log.action}</p>
                      <p className="font-bold">{log.details}</p>
                      <p className="text-[10px] m-muted font-mono">{log.actorEmail || log.actorId} · {formatDateTime(log.createdAt)}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* LIVE SUPPORT CHAT CENTER */}
          {tab === 'support-chat' && profile && (
            <AdminLiveChatCenter adminProfile={profile} />
          )}

          {/* MANUAL PAYMENT METHODS & OFFICIAL ADMIN CONTACT */}
          {tab === 'payments-config' && (
            <AdminManualPaymentsAndContactPanel
              methods={manualPaymentMethods}
              settingsDraft={settingsDraft}
              setSettingsDraft={setSettingsDraft}
              onRefresh={loadAll}
              refreshPublicConfig={refreshPublicConfig}
            />
          )}

          {/* REFUNDS, CANCELLATIONS & AUTO-PAYOUT CENTER */}
          {tab === 'refunds' && profile && (
            <AdminRefundsAndCancellationsPanel
              adminProfile={profile}
              wallets={wallets}
              refunds={refunds}
              cancellations={cancellations}
              settingsDraft={settingsDraft}
              setSettingsDraft={setSettingsDraft}
              onRefresh={loadAll}
              refreshPublicConfig={refreshPublicConfig}
            />
          )}
          {/* V9 ENTERPRISE PANELS */}
          {tab === 'sms-center' && (
            <div className="space-y-4">
              <SmsAndOtpCenterPanel />
              <SmartRegistrationControlPanel
                settingsDraft={settingsDraft}
                setSettingsDraft={setSettingsDraft}
                profiles={profiles}
                refreshPublicConfig={refreshPublicConfig}
                onOpen360={setCustomer360}
              />
            </div>
          )}

          {tab === 'dispatch-center' && (
            <SmartDispatchControlPanel
              settingsDraft={settingsDraft}
              setSettingsDraft={setSettingsDraft}
              zones={zones}
              refreshPublicConfig={refreshPublicConfig}
            />
          )}

          {tab === 'vest-custody' && (
            <VestCustodyAndReconciliationPanel
              captainApps={captainApps}
              wallets={wallets}
              orders={orders}
              settingsDraft={settingsDraft}
              setSettingsDraft={setSettingsDraft}
              onRefresh={loadAll}
              refreshPublicConfig={refreshPublicConfig}
            />
          )}

          {tab === 'legal-about' && (
            <LegalAboutAndRolesPanel
              settingsDraft={settingsDraft}
              setSettingsDraft={setSettingsDraft}
              profiles={profiles}
              refreshPublicConfig={refreshPublicConfig}
              onRefresh={loadAll}
            />
          )}

          {/* V12 – V16 & V4 ENTERPRISE CONTROL CENTERS */}
          {tab === 'service-gate' && (
            <ServiceAndContactMonitorPanel
              settingsDraft={settingsDraft}
              setSettingsDraft={setSettingsDraft}
              refreshPublicConfig={refreshPublicConfig}
            />
          )}
          {tab === 'releases' && <ReleaseCenterPanel />}
          {tab === 'permissions-center' && <PermissionsCenterPanel profiles={profiles} />}
          {tab === 'providers-center' && <ProviderManagementPanel />}
          {tab === 'identity-center' && (
            <IdentityAndDuplicatePanel
              profiles={profiles}
              zones={zones}
              onRefresh={loadAll}
            />
          )}
          {tab === 'receipt-monitor' && <ReceiptFraudMonitorPanel />}
          {tab === 'diagnostics' && <SystemDiagnosticsPanel />}
          {tab === 'profit-reports' && (
            <AdminProfitReportsPanel
              orders={orders}
              walletTxs={walletTxs}
              topups={topups}
              withdrawals={withdrawals}
              profiles={profiles}
              merchants={merchants}
              currentUser={profile}
            />
          )}
        </main>
      </div>

      <Customer360Modal
        customer={customer360}
        wallets={wallets}
        orders={orders}
        tickets={tickets}
        onClose={() => setCustomer360(null)}
        onRefresh={loadAll}
      />

      {/* SMART DISPATCH MODAL */}
      {dispatchTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs" dir="rtl">
          <div className="m-card w-full max-w-lg space-y-4 border-2 border-[#D4AF37]">
            <div className="flex items-center justify-between border-b border-[var(--m-border)] pb-3">
              <h3 className="text-base font-black">التوزيع الذكي للطلب {dispatchTarget.orderCode}</h3>
              <button onClick={() => setDispatchTarget(null)} className="w-8 h-8 rounded-lg m-surface-2 flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <select value={dispatchMode} onChange={(e) => setDispatchMode(e.target.value as typeof dispatchMode)} className="m-input">
                <option value="smart">توزيع ذكي (كباتن المنطقة أولاً ثم التوسع)</option>
                <option value="progressive">توزيع تدريجي على دفعات</option>
                <option value="all_available">إرسال لجميع الكباتن المتاحين</option>
                <option value="limited_count">إرسال لعدد محدد من الكباتن</option>
                <option value="zone_only">إرسال لكباتن منطقة {dispatchTarget.zoneName}</option>
                <option value="manual">إرسال يدوي لكباتن مختارين</option>
              </select>
              {dispatchMode === 'limited_count' && (
                <input type="number" min="1" max="50" value={dispatchLimit} onChange={(e) => setDispatchLimit(e.target.value)} className="m-input" placeholder="عدد الكباتن" />
              )}
              {dispatchMode === 'manual' && (
                <div className="max-h-40 overflow-y-auto space-y-1.5 border border-[var(--m-border)] rounded-xl p-3">
                  {captains.filter((c) => c.captainApproved && !c.isBanned).map((c) => (
                    <label key={c.uid} className="flex items-center gap-2 font-bold">
                      <input type="checkbox" checked={manualCaptainIds.includes(c.uid)} onChange={(e) => setManualCaptainIds((prev) => (e.target.checked ? [...prev, c.uid] : prev.filter((id) => id !== c.uid)))} className="accent-[#D4AF37]" />
                      <span>{c.fullName} ({c.captainAvailable ? 'متاح' : 'غير متاح'})</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <button disabled={busy} onClick={handleDispatch} className="w-full h-11 rounded-xl gold-btn text-sm font-black">إرسال عروض التوصيل الآن</button>
          </div>
        </div>
      )}

      {/* CAPTAIN DOCUMENTS PREVIEW MODAL */}
      {docPreviewCap && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs" onClick={(e) => e.target === e.currentTarget && setDocPreviewCap(null)}>
          <div className="m-card w-full max-w-2xl max-h-[90vh] overflow-y-auto space-y-4 border-2 border-[#D4AF37]">
            <div className="flex items-center justify-between border-b border-[var(--m-border)] pb-3">
              <h3 className="text-base font-black">مستندات الكابتن: {docPreviewCap.fullName}</h3>
              <button onClick={() => setDocPreviewCap(null)} className="w-8 h-8 rounded-lg m-surface-2 flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <p><span className="m-muted font-bold">رقم الهوية:</span> <span className="font-mono font-black">{docPreviewCap.nationalId || '—'}</span></p>
              <p><span className="m-muted font-bold">تاريخ الميلاد:</span> {docPreviewCap.dateOfBirth || '—'}</p>
              <p><span className="m-muted font-bold">العنوان:</span> {docPreviewCap.residenceAddress || '—'}</p>
              <p><span className="m-muted font-bold">المستحقات:</span> {docPreviewCap.payoutMethod} · {docPreviewCap.payoutAccount || '—'} ({docPreviewCap.payoutBeneficiary || '—'})</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { label: 'الصورة الشخصية', url: docPreviewCap.personalPhotoUrl },
                { label: 'صورة المركبة', url: docPreviewCap.vehiclePhotoUrl },
                { label: 'رخصة القيادة', url: docPreviewCap.drivingLicenseUrl },
                { label: 'رخصة المركبة', url: docPreviewCap.vehicleLicenseUrl },
              ].map((d) => (
                <div key={d.label} className="m-surface-2 border rounded-xl p-2.5 space-y-1.5">
                  <p className="text-[11px] font-black">{d.label}</p>
                  {d.url ? <img src={d.url} alt={d.label} className="w-full h-40 object-cover rounded-lg" /> : <p className="text-[11px] m-muted py-6 text-center">لم تُرفق صورة</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MERCHANT DOCUMENTS PREVIEW MODAL */}
      {docPreviewMer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs" onClick={(e) => e.target === e.currentTarget && setDocPreviewMer(null)}>
          <div className="m-card w-full max-w-2xl max-h-[90vh] overflow-y-auto space-y-4 border-2 border-[#D4AF37]">
            <div className="flex items-center justify-between border-b border-[var(--m-border)] pb-3">
              <h3 className="text-base font-black">مستندات المنشأة: {docPreviewMer.businessName}</h3>
              <button onClick={() => setDocPreviewMer(null)} className="w-8 h-8 rounded-lg m-surface-2 flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <p><span className="m-muted font-bold">المالك:</span> {docPreviewMer.ownerFullName || '—'}</p>
              <p><span className="m-muted font-bold">البريد:</span> {docPreviewMer.ownerEmail || '—'}</p>
              <p><span className="m-muted font-bold">الدوام:</span> {docPreviewMer.workingDays || '—'} · {docPreviewMer.workingHours || '—'}</p>
              <p><span className="m-muted font-bold">المستحقات:</span> {docPreviewMer.payoutMethod} · {docPreviewMer.payoutAccount || '—'}</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { label: 'شعار المنشأة', url: docPreviewMer.logoUrl },
                { label: 'صورة الغلاف', url: docPreviewMer.coverUrl },
                { label: 'الترخيص التجاري', url: docPreviewMer.licenseUrl },
                { label: 'هوية المالك', url: docPreviewMer.ownerIdUrl },
              ].map((d) => (
                <div key={d.label} className="m-surface-2 border rounded-xl p-2.5 space-y-1.5">
                  <p className="text-[11px] font-black">{d.label}</p>
                  {d.url ? <img src={d.url} alt={d.label} className="w-full h-40 object-cover rounded-lg" /> : <p className="text-[11px] m-muted py-6 text-center">لم تُرفق صورة</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* RECEIPT IMAGE PREVIEW MODAL */}
      {receiptPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs" onClick={(e) => e.target === e.currentTarget && setReceiptPreview(null)}>
          <div className="m-card w-full max-w-md space-y-3 border-2 border-[#D4AF37]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">إيصال شحن: {receiptPreview.userName}</h3>
              <button onClick={() => setReceiptPreview(null)} className="w-8 h-8 rounded-lg m-surface-2 flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <img src={receiptPreview.receiptImageUrl} alt="إيصال التحويل" className="w-full max-h-[60vh] object-contain rounded-xl border border-[var(--m-border)]" />
            <p className="text-xs font-mono text-center m-muted">المرجع: {receiptPreview.referenceNumber} · {formatMoney(receiptPreview.amount)}</p>
          </div>
        </div>
      )}

      {/* INSPECT WALLET MODAL */}
      {inspectWallet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs" onClick={(e) => e.target === e.currentTarget && setInspectWallet(null)}>
          <div className="m-card w-full max-w-xl max-h-[85vh] overflow-y-auto space-y-3 border-2 border-[#D4AF37]">
            <div className="flex items-center justify-between border-b border-[var(--m-border)] pb-3">
              <div>
                <h3 className="text-sm font-black">{inspectWallet.ownerName}</h3>
                <p className="text-[11px] m-muted font-mono">{inspectWallet.walletType} · {inspectWallet.id}</p>
              </div>
              <button onClick={() => setInspectWallet(null)} className="w-8 h-8 rounded-lg m-surface-2 flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="m-surface-2 rounded-xl p-2.5"><p className="m-muted">المتاح</p><p className="font-black text-emerald-700 dark:text-emerald-400 tabular-nums">{formatMoney(inspectWallet.balance)}</p></div>
              <div className="m-surface-2 rounded-xl p-2.5"><p className="m-muted">المحجوز</p><p className="font-black text-sky-600 tabular-nums">{formatMoney(inspectWallet.reservedBalance ?? 0)}</p></div>
              <div className="m-surface-2 rounded-xl p-2.5"><p className="m-muted">المعلق</p><p className="font-black text-amber-600 tabular-nums">{formatMoney(inspectWallet.pendingBalance ?? 0)}</p></div>
            </div>
            <div className="space-y-1.5">
              {walletTxs.filter((t) => t.walletId === inspectWallet.id).map((t) => (
                <div key={t.id} className="m-surface-2 rounded-xl p-2.5 flex justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-black truncate">{WALLET_TX_LABELS[t.type] || t.type}</p>
                    <p className="text-[10px] m-muted truncate">{t.description}</p>
                  </div>
                  <span className="font-mono font-black shrink-0 tabular-nums">{formatMoney(t.amount)}</span>
                </div>
              ))}
              {walletTxs.filter((t) => t.walletId === inspectWallet.id).length === 0 && (
                <p className="text-xs m-muted text-center py-6">لا توجد حركات لهذه المحفظة بعد.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* REVERSAL ENTRY MODAL */}
      {reversalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <form onSubmit={handleCreateReversal} className="m-card w-full max-w-md space-y-3 border-2 border-rose-500">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-rose-600 dark:text-rose-400">إنشاء قيد عكسي موثق</h3>
              <button type="button" onClick={() => setReversalTarget(null)} className="w-8 h-8 rounded-lg m-surface-2 flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs m-muted leading-relaxed">
              لن يتم حذف القيد الأصلي <span className="font-mono font-black">{reversalTarget.referenceCode}</span> بمبلغ <span className="font-mono font-black">{formatMoney(reversalTarget.amount)}</span>. سيتم إنشاء قيد معاكس مرتبط به رسمياً.
            </p>
            <textarea rows={3} value={reversalReason} onChange={(e) => setReversalReason(e.target.value)} required className="m-textarea text-xs" placeholder="سبب القيد العكسي (إلزامي للتدقيق)..." />
            <button disabled={busy} className="w-full h-11 rounded-xl bg-rose-600 text-white text-xs font-black">تثبيت القيد العكسي</button>
          </form>
        </div>
      )}

      {/* SUSPEND WALLET MODAL */}
      {suspendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <form onSubmit={handleToggleSuspendWallet} className="m-card w-full max-w-md space-y-3 border-2 border-[#D4AF37]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">{suspendTarget.isSuspended ? 'إعادة تفعيل المحفظة' : 'تعليق المحفظة مؤقتاً'}</h3>
              <button type="button" onClick={() => setSuspendTarget(null)} className="w-8 h-8 rounded-lg m-surface-2 flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs font-bold">{suspendTarget.ownerName}</p>
            {!suspendTarget.isSuspended && (
              <textarea rows={2} value={suspendReason} onChange={(e) => setSuspendReason(e.target.value)} required className="m-textarea text-xs" placeholder="سبب التعليق..." />
            )}
            <button disabled={busy} className="w-full h-11 rounded-xl gold-btn text-xs font-black">
              {suspendTarget.isSuspended ? 'تأكيد إعادة التفعيل' : 'تأكيد تعليق المحفظة'}
            </button>
          </form>
        </div>
      )}

      <OrderTimelineModal order={timelineOrder} onClose={() => setTimelineOrder(null)} adaptive />
    </div>
  );
};
