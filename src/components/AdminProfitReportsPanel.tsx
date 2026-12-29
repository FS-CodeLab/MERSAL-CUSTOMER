import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CalendarRange,
  Download,
  Filter,
  Lock,
  Printer,
  RotateCcw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Merchant, Order, Profile, TopupRequest, WalletTransaction, WithdrawalRequest } from '../types';
import { exportToCsv, formatDateTime, formatMoney } from '../lib/pricing';
import { hasPermission } from '../lib/permissions';
import {
  buildAnnualProfitReport,
  buildDailyProfitReport,
  buildFilteredAccountingSummary,
  buildMonthlyProfitReport,
  buildSemiAnnualProfitReport,
  buildWeeklyProfitReport,
  filterOrdersForReport,
  filterWalletTxsForReport,
  ProfitReportFilters,
} from '../lib/profitReports';
import { MersalLogo } from './MersalLogo';

interface AdminProfitReportsPanelProps {
  orders: Order[];
  walletTxs: WalletTransaction[];
  topups?: TopupRequest[];
  withdrawals?: WithdrawalRequest[];
  profiles?: Profile[];
  merchants?: Merchant[];
  currentUser?: Profile | null;
}

export const AdminProfitReportsPanel: React.FC<AdminProfitReportsPanelProps> = ({
  orders,
  walletTxs,
  topups = [],
  withdrawals = [],
  profiles = [],
  merchants = [],
  currentUser,
}) => {
  const canView = hasPermission(currentUser?.role || 'admin', 'admin.profits.view');
  const canExport = hasPermission(currentUser?.role || 'admin', 'admin.reports.export');

  const currentYear = new Date().getFullYear();
  const [periodMode, setPeriodMode] = useState<'daily' | 'weekly' | 'monthly' | 'semiannual' | 'annual' | 'overview'>('semiannual');
  const [weeksWindow, setWeeksWindow] = useState<8 | 12 | 16>(12);
  const [selectedHalf, setSelectedHalf] = useState<'current' | 'previous'>('current');
  const [showFilters, setShowFilters] = useState(true);

  // Comprehensive Filters
  const [filters, setFilters] = useState<ProfitReportFilters>({
    dateFrom: '',
    dateTo: '',
    year: undefined,
    half: 'all',
    weekKey: '',
    roleFilter: 'all',
    entityId: '',
    paymentMethod: 'all',
    orderStatus: 'all',
    settlementStatus: 'all',
    txType: 'all',
  });

  const resetFilters = () =>
    setFilters({
      dateFrom: '',
      dateTo: '',
      year: undefined,
      half: 'all',
      weekKey: '',
      roleFilter: 'all',
      entityId: '',
      paymentMethod: 'all',
      orderStatus: 'all',
      settlementStatus: 'all',
      txType: 'all',
    });

  const filteredOrders = useMemo(() => filterOrdersForReport(orders, filters), [orders, filters]);
  const filteredTxs = useMemo(() => filterWalletTxsForReport(walletTxs, filters), [walletTxs, filters]);

  const weeklyReport = useMemo(
    () => buildWeeklyProfitReport(filteredOrders, filteredTxs, weeksWindow),
    [filteredOrders, filteredTxs, weeksWindow],
  );

  const displayedWeeks = useMemo(() => {
    if (!filters.weekKey) return weeklyReport.weeks;
    return weeklyReport.weeks.filter((w) => w.weekKey === filters.weekKey);
  }, [weeklyReport.weeks, filters.weekKey]);

  const semiAnnual = useMemo(
    () => buildSemiAnnualProfitReport(filteredOrders, filteredTxs, new Date(), filters.year),
    [filteredOrders, filteredTxs, filters.year],
  );

  const dailyReport = useMemo(
    () => buildDailyProfitReport(filteredOrders, filteredTxs, 14),
    [filteredOrders, filteredTxs],
  );

  const monthlyReport = useMemo(
    () => buildMonthlyProfitReport(filteredOrders, filteredTxs, filters.year || currentYear),
    [filteredOrders, filteredTxs, filters.year, currentYear],
  );

  const annualReport = useMemo(
    () => buildAnnualProfitReport(filteredOrders, filteredTxs, 3),
    [filteredOrders, filteredTxs],
  );

  const summary = useMemo(
    () => buildFilteredAccountingSummary(orders, walletTxs, topups, withdrawals, profiles, filters),
    [orders, walletTxs, topups, withdrawals, profiles, filters],
  );

  const activeHalf = selectedHalf === 'current' ? semiAnnual.currentHalf : semiAnnual.previousHalf;

  const yearOptions = useMemo(() => {
    const set = new Set<number>([currentYear, currentYear - 1]);
    orders.forEach((o) => {
      const y = new Date(o.updatedAt || o.createdAt).getFullYear();
      if (y > 2020 && y < 2100) set.add(y);
    });
    return [...set].sort((a, b) => b - a);
  }, [orders, currentYear]);

  const entityOptions = useMemo(() => {
    const list: Array<{ id: string; label: string }> = [];
    profiles.slice(0, 120).forEach((p) => {
      const roleAr = p.role === 'captain' ? 'كابتن' : p.role === 'merchant' ? 'تاجر' : p.role === 'admin' ? 'مدير' : 'مواطن';
      list.push({ id: p.uid, label: `[${roleAr}] ${p.fullName}` });
    });
    merchants.forEach((m) => {
      if (!list.some((x) => x.id === m.id)) {
        list.push({ id: m.id, label: `[متجر] ${m.name}` });
      }
    });
    return list;
  }, [profiles, merchants]);

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (filters.dateFrom) parts.push(`من ${filters.dateFrom}`);
    if (filters.dateTo) parts.push(`إلى ${filters.dateTo}`);
    if (filters.year) parts.push(`سنة ${filters.year}`);
    if (filters.half === '1') parts.push('النصف الأول H1');
    if (filters.half === '2') parts.push('النصف الثاني H2');
    if (filters.roleFilter && filters.roleFilter !== 'all') parts.push(`الدور: ${filters.roleFilter}`);
    if (filters.paymentMethod && filters.paymentMethod !== 'all') parts.push(`الدفع: ${filters.paymentMethod}`);
    if (filters.orderStatus && filters.orderStatus !== 'all') parts.push(`الحالة: ${filters.orderStatus}`);
    if (filters.settlementStatus && filters.settlementStatus !== 'all') parts.push(`التسوية: ${filters.settlementStatus}`);
    return parts.length > 0 ? parts.join(' · ') : 'كل البيانات المتاحة';
  }, [filters]);

  const exportActiveCsv = () => {
    if (!canExport) return;
    if (periodMode === 'weekly') {
      exportToCsv(
        `mersal-weekly-profit-${new Date().toISOString().slice(0, 10)}.csv`,
        [
          'الأسبوع',
          'عدد الطلبات المكتملة',
          'حجم الطلبات (₪)',
          'عمولة التوصيل (₪)',
          'عمولة المتاجر (₪)',
          'رسوم التسجيل (₪)',
          'صافي ربح المنصة (₪)',
          'مستحقات الكباتن (₪)',
          'صافي التجار (₪)',
          'هامش الربح %',
        ],
        displayedWeeks.map((w) => [
          w.label,
          w.ordersCount,
          w.grossVolume,
          w.deliveryCommission,
          w.merchantCommission,
          w.registrationFees,
          w.netProfit,
          w.captainDues,
          w.merchantNet,
          w.profitMarginPct,
        ]),
      );
      return;
    }

    if (periodMode === 'daily') {
      exportToCsv(
        `mersal-daily-profit-${new Date().toISOString().slice(0, 10)}.csv`,
        ['اليوم', 'الطلبات', 'حجم الطلبات (₪)', 'العمولات (₪)', 'رسوم التسجيل (₪)', 'صافي الربح (₪)', 'مستحقات الكباتن (₪)', 'صافي التجار (₪)'],
        dailyReport.days.map((d) => [d.dayKey, d.ordersCount, d.grossVolume, d.ordersCommission, d.registrationFees, d.netProfit, d.captainDues, d.merchantNet]),
      );
      return;
    }

    if (periodMode === 'monthly') {
      exportToCsv(
        `mersal-monthly-profit-${monthlyReport.year}.csv`,
        ['الشهر', 'الطلبات', 'حجم الطلبات (₪)', 'عمولة التوصيل (₪)', 'عمولة المتاجر (₪)', 'رسوم التسجيل (₪)', 'صافي الربح (₪)', 'مستحقات الكباتن (₪)', 'صافي التجار (₪)'],
        monthlyReport.months.map((m) => [m.label, m.ordersCount, m.grossVolume, m.deliveryCommission, m.merchantCommission, m.registrationFees, m.netProfit, m.captainDues, m.merchantNet]),
      );
      return;
    }

    if (periodMode === 'annual') {
      exportToCsv(
        `mersal-annual-profit-${new Date().toISOString().slice(0, 10)}.csv`,
        ['السنة', 'الطلبات', 'حجم الطلبات (₪)', 'العمولات (₪)', 'رسوم التسجيل (₪)', 'صافي الربح (₪)', 'مستحقات الكباتن (₪)', 'صافي التجار (₪)'],
        annualReport.map((a) => [a.year, a.ordersCount, a.grossVolume, a.ordersCommission, a.registrationFees, a.netProfit, a.captainDues, a.merchantNet]),
      );
      return;
    }

    if (periodMode === 'overview') {
      exportToCsv(
        `mersal-accounting-summary-${new Date().toISOString().slice(0, 10)}.csv`,
        ['البند المالي', 'القيمة (₪ أو عدد)'],
        [
          ['الطلبات المكتملة', summary.completedOrdersCount],
          ['الطلبات الملغاة', summary.cancelledOrdersCount],
          ['إجمالي الإيداعات المعتمدة', summary.totalDeposits],
          ['إجمالي السحوبات المصروفة', summary.totalWithdrawals],
          ['إجمالي الاستردادات', summary.totalRefunds],
          ['إجمالي التحويلات الداخلية', summary.totalInternalTransfers],
          ['إجمالي رسوم التوصيل', summary.totalDeliveryFees],
          ['حجم الطلبات (GMV)', summary.totalGrossVolume],
          ['عمولة التوصيل', summary.totalDeliveryCommission],
          ['عمولة المتاجر', summary.totalMerchantCommission],
          ['رسوم التسجيل', summary.totalRegistrationFees],
          ['مستحقات الكباتن', summary.totalCaptainDues],
          ['مستحقات التجار', summary.totalMerchantDues],
          ['صافي أرباح المنصة', summary.netProfit],
        ],
      );
      return;
    }

    exportToCsv(
      `mersal-semiannual-profit-${activeHalf.id}.csv`,
      [
        'الشهر',
        'عدد الطلبات المكتملة',
        'حجم الطلبات (₪)',
        'عمولة التوصيل (₪)',
        'عمولة المتاجر (₪)',
        'رسوم التسجيل (₪)',
        'صافي ربح المنصة (₪)',
        'مستحقات الكباتن (₪)',
        'صافي التجار (₪)',
        'متوسط الطلب (₪)',
      ],
      activeHalf.months.map((m) => [
        m.label,
        m.ordersCount,
        m.grossVolume,
        m.deliveryCommission,
        m.merchantCommission,
        m.registrationFees,
        m.netProfit,
        m.captainDues,
        m.merchantNet,
        m.avgOrderValue,
      ]),
    );
  };

  if (!canView) {
    return (
      <div className="m-card p-6 text-center space-y-2 border border-rose-500/40">
        <Lock className="w-8 h-8 mx-auto text-rose-500" />
        <h3 className="text-base font-black">وصول مقيّد بالصلاحيات</h3>
        <p className="text-xs m-muted">لا تملك صلاحية عرض التقارير المحاسبية والأرباح (admin.profits.view).</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Official Print / PDF Report Header (shown ONLY in print) */}
      <div className="hidden print:block border-b-2 border-[#0B192C] pb-4 mb-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <MersalLogo className="w-12 h-12 rounded-xl" />
            <div>
              <h1 className="text-lg font-black text-[#0B192C]">مِرسال للنقليات والخدمات اللوجستية</h1>
              <p className="text-xs font-bold text-slate-700">تقرير المحاسبة والأرباح التنفيذي ({periodMode === 'weekly' ? 'أسبوعي' : periodMode === 'overview' ? 'شامل' : 'نصف سنوي'})</p>
              <p className="text-[10px] text-slate-600 mt-0.5">الفلاتر النشطة: {activeFilterSummary}</p>
            </div>
          </div>
          <div className="text-left text-[10px] text-slate-600 space-y-0.5">
            <p>تاريخ الإصدار: {formatDateTime(new Date().toISOString())}</p>
            <p>الموظف المُصدر: {currentUser?.fullName || 'الإدارة المالية'}</p>
            <p>إدارة م. فراس سحويل — شركة الركن</p>
          </div>
        </div>
      </div>

      {/* Header Banner */}
      <div className="m-promo-banner flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#F5DE8A]">
            <CalendarRange className="w-4 h-4 shrink-0" />
            <span>التقارير المحاسبية والأرباح · بيانات فعلية من دفتر الأستاذ</span>
          </div>
          <h2 className="text-xl font-black text-white">
            تقارير الأرباح الأسبوعية والنصف سنوية والتدفقات المالية
          </h2>
          <p className="text-xs text-slate-200 max-w-2xl leading-relaxed">
            تحليل متكامل للإيداعات والسحوبات والتحويلات ورسوم التوصيل والطلبات المكتملة والملغاة وعمولات الشركة ومستحقات الكباتن والتجار وصافي الربح.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="h-10 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-black inline-flex items-center gap-1.5"
          >
            <Filter className="w-3.5 h-3.5" />
            {showFilters ? 'إخفاء الفلاتر' : 'إظهار الفلاتر'}
          </button>
          {canExport && (
            <>
              <button
                type="button"
                onClick={exportActiveCsv}
                className="h-10 px-4 rounded-xl gold-btn text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                تصدير CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="h-10 px-4 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                طباعة PDF
              </button>
            </>
          )}
        </div>
      </div>

      {/* Advanced Filters Bar */}
      {showFilters && (
        <div className="m-card space-y-3 border border-[#D4AF37]/35 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-black inline-flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-[#D4AF37]" />
              فلاتر التقارير المحاسبية المتقدمة
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="text-[11px] font-bold text-[var(--m-orange-text)] inline-flex items-center gap-1 hover:underline"
            >
              <RotateCcw className="w-3 h-3" />
              إعادة تعيين الفلاتر
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
            <div>
              <label className="block text-[10px] font-bold m-muted mb-1">من تاريخ</label>
              <input
                type="date"
                value={filters.dateFrom || ''}
                onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                className="m-input h-9 text-xs"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold m-muted mb-1">إلى تاريخ</label>
              <input
                type="date"
                value={filters.dateTo || ''}
                onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                className="m-input h-9 text-xs"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold m-muted mb-1">السنة</label>
              <select
                value={filters.year || ''}
                onChange={(e) => setFilters((f) => ({ ...f, year: e.target.value ? Number(e.target.value) : undefined }))}
                className="m-input h-9 text-xs"
              >
                <option value="">كل السنوات</option>
                {yearOptions.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold m-muted mb-1">نصف السنة</label>
              <select
                value={filters.half || 'all'}
                onChange={(e) => setFilters((f) => ({ ...f, half: e.target.value as ProfitReportFilters['half'] }))}
                className="m-input h-9 text-xs"
              >
                <option value="all">الكل</option>
                <option value="1">النصف الأول (H1)</option>
                <option value="2">النصف الثاني (H2)</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold m-muted mb-1">أسبوع محدد</label>
              <select
                value={filters.weekKey || ''}
                onChange={(e) => setFilters((f) => ({ ...f, weekKey: e.target.value }))}
                className="m-input h-9 text-xs"
              >
                <option value="">كل الأسابيع</option>
                {weeklyReport.weeks.map((w) => (
                  <option key={w.weekKey} value={w.weekKey}>{w.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold m-muted mb-1">نوع الحساب / الدور</label>
              <select
                value={filters.roleFilter || 'all'}
                onChange={(e) => setFilters((f) => ({ ...f, roleFilter: e.target.value as ProfitReportFilters['roleFilter'] }))}
                className="m-input h-9 text-xs"
              >
                <option value="all">كل الأدوار</option>
                <option value="citizen">مواطن</option>
                <option value="captain">كابتن</option>
                <option value="merchant">تاجر / مطعم</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold m-muted mb-1">مستخدم / كابتن / متجر</label>
              <select
                value={filters.entityId || ''}
                onChange={(e) => setFilters((f) => ({ ...f, entityId: e.target.value }))}
                className="m-input h-9 text-xs"
              >
                <option value="">الجميع</option>
                {entityOptions.map((en) => (
                  <option key={en.id} value={en.id}>{en.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold m-muted mb-1">طريقة الدفع</label>
              <select
                value={filters.paymentMethod || 'all'}
                onChange={(e) => setFilters((f) => ({ ...f, paymentMethod: e.target.value as ProfitReportFilters['paymentMethod'] }))}
                className="m-input h-9 text-xs"
              >
                <option value="all">كل الطرق</option>
                <option value="wallet">المحفظة</option>
                <option value="cash">نقدي</option>
                <option value="bank_transfer">تحويل بنكي</option>
                <option value="jawwal_pay">Jawwal Pay</option>
                <option value="palpay">PalPay</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold m-muted mb-1">حالة الطلب</label>
              <select
                value={filters.orderStatus || 'all'}
                onChange={(e) => setFilters((f) => ({ ...f, orderStatus: e.target.value as ProfitReportFilters['orderStatus'] }))}
                className="m-input h-9 text-xs"
              >
                <option value="all">كل الحالات</option>
                <option value="completed">مكتمل</option>
                <option value="cancelled">ملغي</option>
                <option value="active">نشط / قيد التنفيذ</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold m-muted mb-1">حالة التسوية</label>
              <select
                value={filters.settlementStatus || 'all'}
                onChange={(e) => setFilters((f) => ({ ...f, settlementStatus: e.target.value as ProfitReportFilters['settlementStatus'] }))}
                className="m-input h-9 text-xs"
              >
                <option value="all">الكل</option>
                <option value="settled">تمت التسوية</option>
                <option value="pending">قيد التسوية</option>
                <option value="reversed">معكوسة</option>
              </select>
            </div>
          </div>
          <p className="text-[11px] m-muted">الفلاتر النشطة: <strong className="text-[var(--m-text)]">{activeFilterSummary}</strong></p>
        </div>
      )}

      {/* Comprehensive Financial KPIs Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="m-orange-card py-3">
          <p className="text-[10px] font-bold text-orange-100">صافي أرباح المنصة</p>
          <p className="text-xl font-black text-white tabular-nums mt-0.5">{formatMoney(summary.netProfit)}</p>
          <p className="text-[10px] text-orange-100 mt-0.5">
            {summary.yoyNetProfitPct !== null ? `سنوياً: ${summary.yoyNetProfitPct >= 0 ? '+' : ''}${summary.yoyNetProfitPct}%` : 'عمولات + رسوم تسجيل'}
          </p>
        </div>
        <div className="m-card py-3">
          <p className="text-[10px] font-bold m-muted">الإيداعات / السحوبات</p>
          <p className="text-sm font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">+{formatMoney(summary.totalDeposits)}</p>
          <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 tabular-nums">-{formatMoney(summary.totalWithdrawals)}</p>
        </div>
        <div className="m-card py-3">
          <p className="text-[10px] font-bold m-muted">التحويلات الداخلية / رسوم التوصيل</p>
          <p className="text-sm font-black tabular-nums mt-0.5">{formatMoney(summary.totalInternalTransfers)}</p>
          <p className="text-[11px] m-muted tabular-nums">توصيل: {formatMoney(summary.totalDeliveryFees)}</p>
        </div>
        <div className="m-card py-3">
          <p className="text-[10px] font-bold m-muted">الطلبات (مكتملة / ملغاة)</p>
          <p className="text-lg font-black tabular-nums mt-0.5">
            <span className="text-emerald-700 dark:text-emerald-400">{summary.completedOrdersCount}</span>
            <span className="text-xs m-muted mx-1.5">/</span>
            <span className="text-rose-600 dark:text-rose-400">{summary.cancelledOrdersCount}</span>
          </p>
          <p className="text-[10px] m-muted tabular-nums">كباتن: {formatMoney(summary.totalCaptainDues)} · تجار: {formatMoney(summary.totalMerchantDues)}</p>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="m-card flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl m-surface-2 border border-[var(--m-border)]">
          {(
            [
              { id: 'daily', label: 'يومي (14 يوماً)' },
              { id: 'weekly', label: `أسبوعي (${weeksWindow} أسبوعاً)` },
              { id: 'monthly', label: `شهري (${monthlyReport.year})` },
              { id: 'semiannual', label: 'نصف سنوي (6 أشهر)' },
              { id: 'annual', label: 'سنوي' },
              { id: 'overview', label: 'العمولات والأداء' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPeriodMode(item.id)}
              className={`px-3 py-2 rounded-lg text-xs font-black transition-colors whitespace-nowrap ${
                periodMode === item.id
                  ? 'bg-[#0F223D] text-[#F5DE8A] shadow-sm'
                  : 'text-[var(--m-muted)] hover:text-[var(--m-text)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {periodMode === 'semiannual' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedHalf('current')}
              className={`m-chip text-xs py-1.5 px-3 ${selectedHalf === 'current' ? 'm-chip-active' : ''}`}
            >
              {semiAnnual.currentHalf.label}
            </button>
            <button
              type="button"
              onClick={() => setSelectedHalf('previous')}
              className={`m-chip text-xs py-1.5 px-3 ${selectedHalf === 'previous' ? 'm-chip-active' : ''}`}
            >
              {semiAnnual.previousHalf.label}
            </button>
          </div>
        )}
        {periodMode === 'weekly' && (
          <div className="flex items-center gap-1.5">
            {([8, 12, 16] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWeeksWindow(w)}
                className={`m-chip text-xs py-1.5 px-3 ${weeksWindow === w ? 'm-chip-active' : ''}`}
              >
                آخر {w} أسبوع
              </button>
            ))}
          </div>
        )}
      </div>

      {/* SEMI-ANNUAL VIEW */}
      {periodMode === 'semiannual' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="m-card">
              <p className="text-[11px] font-bold m-muted">صافي ربح {activeHalf.id}</p>
              <p className="text-2xl font-black text-[var(--m-orange-text)] tabular-nums mt-1">{formatMoney(activeHalf.netProfit)}</p>
              <p className="text-[11px] m-muted mt-1 tabular-nums">هامش الربح: {activeHalf.profitMarginPct}%</p>
            </div>
            <div className="m-card">
              <p className="text-[11px] font-bold m-muted">حجم الطلبات المكتملة (GMV)</p>
              <p className="text-2xl font-black tabular-nums mt-1">{formatMoney(activeHalf.grossVolume)}</p>
              <p className="text-[11px] m-muted mt-1 tabular-nums">{activeHalf.ordersCount} طلب · متوسط {formatMoney(activeHalf.avgOrderValue)}</p>
            </div>
            <div className="m-card">
              <p className="text-[11px] font-bold m-muted">تفصيل عمولات المنصة</p>
              <p className="text-xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">{formatMoney(activeHalf.ordersCommission)}</p>
              <p className="text-[11px] m-muted mt-1 tabular-nums">
                توصيل {formatMoney(activeHalf.deliveryCommission)} · متاجر {formatMoney(activeHalf.merchantCommission)} · تسجيل {formatMoney(activeHalf.registrationFees)}
              </p>
            </div>
            <div className="m-card">
              <p className="text-[11px] font-bold m-muted">المقارنة بالنصف السابق (HoH)</p>
              <div className="flex items-center gap-1.5 mt-1">
                {semiAnnual.halfOverHalfPct !== null ? (
                  <>
                    {semiAnnual.halfOverHalfPct >= 0 ? (
                      <TrendingUp className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <TrendingDown className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                    )}
                    <span className={`text-xl font-black tabular-nums ${semiAnnual.halfOverHalfPct >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                      {semiAnnual.halfOverHalfPct >= 0 ? '+' : ''}{semiAnnual.halfOverHalfPct}%
                    </span>
                  </>
                ) : (
                  <span className="text-sm font-black m-muted">فترة تأسيسية</span>
                )}
              </div>
              <p className="text-[11px] m-muted mt-1 tabular-nums">
                الفرق: {semiAnnual.halfOverHalfDelta >= 0 ? '+' : ''}{formatMoney(semiAnnual.halfOverHalfDelta)}
              </p>
            </div>
          </div>

          <div className="m-card space-y-3">
            <h3 className="text-sm font-black">الأداء الشهري داخل {activeHalf.label}</h3>
            <div className="h-72" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activeHalf.months}>
                  <CartesianGrid stroke="rgba(100,116,139,0.22)" vertical={false} />
                  <XAxis dataKey="label" stroke="var(--m-muted)" fontSize={12} />
                  <YAxis stroke="var(--m-muted)" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F223D', border: '1px solid rgba(212,175,55,0.5)', borderRadius: 12, color: '#F4F6FA', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="grossVolume" name="حجم الطلبات (₪)" fill="#1D3E6E" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="netProfit" name="صافي ربح المنصة (₪)" fill="#C2410C" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="captainDues" name="مستحقات الكباتن (₪)" fill="#B48A2C" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="m-card p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="m-surface-2 border-b border-[var(--m-border)] font-black">
                  <tr>
                    <th className="px-4 py-3 text-right">الشهر</th>
                    <th className="px-4 py-3 text-center">الطلبات</th>
                    <th className="px-4 py-3 text-left">حجم المبيعات</th>
                    <th className="px-4 py-3 text-left">عمولة التوصيل</th>
                    <th className="px-4 py-3 text-left">عمولة المتاجر</th>
                    <th className="px-4 py-3 text-left">رسوم التسجيل</th>
                    <th className="px-4 py-3 text-left">صافي ربح المنصة</th>
                    <th className="px-4 py-3 text-left">مستحقات الكباتن</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--m-border)]">
                  {activeHalf.months.map((m) => (
                    <tr key={m.monthKey} className="hover:bg-[var(--m-surface-2)]/60">
                      <td className="px-4 py-2.5 font-black">{m.label}</td>
                      <td className="px-4 py-2.5 text-center font-mono tabular-nums">{m.ordersCount}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums">{formatMoney(m.grossVolume)}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums">{formatMoney(m.deliveryCommission)}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums">{formatMoney(m.merchantCommission)}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums">{formatMoney(m.registrationFees)}</td>
                      <td className="px-4 py-2.5 text-left font-mono font-black text-[var(--m-orange-text)] tabular-nums">{formatMoney(m.netProfit)}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatMoney(m.captainDues)}</td>
                    </tr>
                  ))}
                  <tr className="m-surface-2 font-black border-t-2 border-[var(--m-border)]">
                    <td className="px-4 py-3">الإجمالي النصف سنوي</td>
                    <td className="px-4 py-3 text-center font-mono tabular-nums">{activeHalf.ordersCount}</td>
                    <td className="px-4 py-3 text-left font-mono tabular-nums">{formatMoney(activeHalf.grossVolume)}</td>
                    <td className="px-4 py-3 text-left font-mono tabular-nums">{formatMoney(activeHalf.deliveryCommission)}</td>
                    <td className="px-4 py-3 text-left font-mono tabular-nums">{formatMoney(activeHalf.merchantCommission)}</td>
                    <td className="px-4 py-3 text-left font-mono tabular-nums">{formatMoney(activeHalf.registrationFees)}</td>
                    <td className="px-4 py-3 text-left font-mono text-[var(--m-orange-text)] tabular-nums">{formatMoney(activeHalf.netProfit)}</td>
                    <td className="px-4 py-3 text-left font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">{formatMoney(activeHalf.captainDues)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* WEEKLY VIEW */}
      {periodMode === 'weekly' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="m-card">
              <p className="text-[11px] font-bold m-muted">ربح الأسبوع الحالي</p>
              <p className="text-2xl font-black text-[var(--m-orange-text)] tabular-nums mt-1">{formatMoney(weeklyReport.currentWeekProfit)}</p>
              <p className="text-[11px] m-muted mt-1 tabular-nums">السابق: {formatMoney(weeklyReport.previousWeekProfit)}</p>
            </div>
            <div className="m-card">
              <p className="text-[11px] font-bold m-muted">إجمالي صافي الأرباح ({weeksWindow} أسبوع)</p>
              <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">{formatMoney(weeklyReport.totalNetProfit)}</p>
              <p className="text-[11px] m-muted mt-1 tabular-nums">عمولات {formatMoney(weeklyReport.totalOrdersCommission)} · تسجيل {formatMoney(weeklyReport.totalRegistrationFees)}</p>
            </div>
            <div className="m-card">
              <p className="text-[11px] font-bold m-muted">التغير الأسبوعي (WoW)</p>
              <p className={`text-xl font-black tabular-nums mt-1 ${weeklyReport.weekOverWeekDelta >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                {weeklyReport.weekOverWeekPct !== null ? `${weeklyReport.weekOverWeekPct >= 0 ? '+' : ''}${weeklyReport.weekOverWeekPct}%` : '—'}
              </p>
              <p className="text-[11px] m-muted mt-1 tabular-nums">الفرق: {weeklyReport.weekOverWeekDelta >= 0 ? '+' : ''}{formatMoney(weeklyReport.weekOverWeekDelta)}</p>
            </div>
            <div className="m-card">
              <p className="text-[11px] font-bold m-muted">أفضل أسبوع</p>
              <p className="text-xl font-black tabular-nums mt-1">{formatMoney(weeklyReport.bestWeekProfit)}</p>
              <p className="text-[11px] m-muted mt-1 truncate">{weeklyReport.bestWeekLabel}</p>
            </div>
          </div>

          <div className="m-card space-y-3">
            <h3 className="text-sm font-black">منحنى الأرباح الأسبوعية</h3>
            <div className="h-72" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={displayedWeeks}>
                  <defs>
                    <linearGradient id="weeklyProfitGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#C2410C" stopOpacity={0.38} />
                      <stop offset="95%" stopColor="#C2410C" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(100,116,139,0.22)" vertical={false} />
                  <XAxis dataKey="weekKey" stroke="var(--m-muted)" fontSize={10} />
                  <YAxis stroke="var(--m-muted)" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F223D', border: '1px solid rgba(212,175,55,0.5)', borderRadius: 12, color: '#F4F6FA', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="netProfit" name="صافي الربح (₪)" stroke="#C2410C" strokeWidth={2.5} fill="url(#weeklyProfitGrad)" />
                  <Area type="monotone" dataKey="ordersCommission" name="عمولة الطلبات (₪)" stroke="#1D3E6E" strokeWidth={2} fillOpacity={0} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="m-card p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="m-surface-2 border-b border-[var(--m-border)] font-black">
                  <tr>
                    <th className="px-4 py-3 text-right">الأسبوع</th>
                    <th className="px-4 py-3 text-center">الطلبات</th>
                    <th className="px-4 py-3 text-left">حجم الطلبات</th>
                    <th className="px-4 py-3 text-left">العمولات</th>
                    <th className="px-4 py-3 text-left">رسوم التسجيل</th>
                    <th className="px-4 py-3 text-left">صافي الربح</th>
                    <th className="px-4 py-3 text-left">الهامش</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--m-border)]">
                  {[...displayedWeeks].reverse().map((w) => (
                    <tr key={w.weekKey} className="hover:bg-[var(--m-surface-2)]/60">
                      <td className="px-4 py-2.5 font-black whitespace-nowrap">{w.label}</td>
                      <td className="px-4 py-2.5 text-center font-mono tabular-nums">{w.ordersCount}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums">{formatMoney(w.grossVolume)}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums">{formatMoney(w.ordersCommission)}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums">{formatMoney(w.registrationFees)}</td>
                      <td className="px-4 py-2.5 text-left font-mono font-black text-[var(--m-orange-text)] tabular-nums">{formatMoney(w.netProfit)}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums">{w.profitMarginPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* OVERVIEW: REVENUE VS EXPENSES + COMMISSIONS + PERFORMANCE */}
      {periodMode === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="m-card space-y-3">
              <h3 className="text-sm font-black">الإيرادات مقابل المصروفات والتدفقات</h3>
              <div className="h-64" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.revenueVsExpenses}>
                    <CartesianGrid stroke="rgba(100,116,139,0.22)" vertical={false} />
                    <XAxis dataKey="name" stroke="var(--m-muted)" fontSize={10} />
                    <YAxis stroke="var(--m-muted)" fontSize={11} />
                    <Tooltip contentStyle={{ backgroundColor: '#0F223D', border: '1px solid rgba(212,175,55,0.5)', borderRadius: 12, color: '#F4F6FA', fontSize: 12 }} />
                    <Bar dataKey="value" name="المبلغ (₪)" radius={[6, 6, 0, 0]}>
                      {summary.revenueVsExpenses.map((entry, idx) => (
                        <Cell key={idx} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="m-card space-y-3">
              <h3 className="text-sm font-black">توزيع العمولات وإيرادات المنصة</h3>
              <div className="h-64" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={summary.commissionBreakdown.filter((x) => x.value > 0)}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={80}
                      label
                    >
                      {summary.commissionBreakdown.filter((x) => x.value > 0).map((entry, idx) => (
                        <Cell key={idx} fill={entry.fill} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ backgroundColor: '#0F223D', border: '1px solid rgba(212,175,55,0.5)', borderRadius: 12, color: '#F4F6FA', fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="m-card space-y-2.5">
              <h4 className="text-sm font-black">أداء الكباتن (أعلى مستحقات)</h4>
              {summary.topCaptains.length === 0 ? (
                <p className="text-xs m-muted py-3 text-center">لا توجد بيانات كباتن مطابقة للفلاتر.</p>
              ) : (
                summary.topCaptains.map((c) => (
                  <div key={c.id} className="flex items-center justify-between text-xs py-2 border-b border-[var(--m-border)] last:border-0">
                    <div>
                      <p className="font-black">{c.name}</p>
                      <p className="text-[10px] m-muted">{c.ordersCount} طلب مكتمل · عمولة للمنصة {formatMoney(c.commissionGenerated)}</p>
                    </div>
                    <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">{formatMoney(c.dues)}</span>
                  </div>
                ))
              )}
            </div>

            <div className="m-card space-y-2.5">
              <h4 className="text-sm font-black">أداء المطاعم والمتاجر (أعلى مبيعات)</h4>
              {summary.topMerchants.length === 0 ? (
                <p className="text-xs m-muted py-3 text-center">لا توجد بيانات متاجر مطابقة للفلاتر.</p>
              ) : (
                summary.topMerchants.map((m) => (
                  <div key={m.id} className="flex items-center justify-between text-xs py-2 border-b border-[var(--m-border)] last:border-0">
                    <div>
                      <p className="font-black">{m.name}</p>
                      <p className="text-[10px] m-muted">{m.ordersCount} طلب · عمولة للمنصة {formatMoney(m.commissionGenerated)}</p>
                    </div>
                    <span className="font-mono font-black text-[var(--m-orange-text)] tabular-nums">{formatMoney(m.volume)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {/* DAILY VIEW */}
      {periodMode === 'daily' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="m-card">
              <p className="text-[11px] font-bold m-muted">ربح اليوم</p>
              <p className="text-2xl font-black text-[var(--m-orange-text)] tabular-nums mt-1">{formatMoney(dailyReport.todayProfit)}</p>
            </div>
            <div className="m-card">
              <p className="text-[11px] font-bold m-muted">إجمالي صافي آخر 14 يوماً</p>
              <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">{formatMoney(dailyReport.totalNetProfit)}</p>
            </div>
            <div className="m-card">
              <p className="text-[11px] font-bold m-muted">الطلبات المكتملة (14 يوماً)</p>
              <p className="text-2xl font-black tabular-nums mt-1">{dailyReport.totalOrders}</p>
            </div>
          </div>
          <div className="m-card p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="m-surface-2 border-b border-[var(--m-border)] font-black">
                  <tr>
                    <th className="px-4 py-3 text-right">اليوم</th>
                    <th className="px-4 py-3 text-center">الطلبات</th>
                    <th className="px-4 py-3 text-left">الحجم</th>
                    <th className="px-4 py-3 text-left">العمولات</th>
                    <th className="px-4 py-3 text-left">رسوم التسجيل</th>
                    <th className="px-4 py-3 text-left">صافي الربح</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--m-border)]">
                  {[...dailyReport.days].reverse().map((d) => (
                    <tr key={d.dayKey}>
                      <td className="px-4 py-2.5 font-black">{d.label} ({d.dayKey})</td>
                      <td className="px-4 py-2.5 text-center font-mono tabular-nums">{d.ordersCount}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums">{formatMoney(d.grossVolume)}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums">{formatMoney(d.ordersCommission)}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums">{formatMoney(d.registrationFees)}</td>
                      <td className="px-4 py-2.5 text-left font-mono font-black text-[var(--m-orange-text)] tabular-nums">{formatMoney(d.netProfit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MONTHLY VIEW */}
      {periodMode === 'monthly' && (
        <div className="space-y-4">
          <div className="m-card space-y-3">
            <h3 className="text-sm font-black">الأرباح الشهرية الكاملة لسنة {monthlyReport.year} (12 شهراً)</h3>
            <div className="h-72" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyReport.months}>
                  <CartesianGrid stroke="rgba(100,116,139,0.22)" vertical={false} />
                  <XAxis dataKey="label" stroke="var(--m-muted)" fontSize={10} />
                  <YAxis stroke="var(--m-muted)" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F223D', border: '1px solid rgba(212,175,55,0.5)', borderRadius: 12, color: '#F4F6FA', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="netProfit" name="صافي ربح المنصة (₪)" fill="#C2410C" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="ordersCommission" name="العمولات (₪)" fill="#1D3E6E" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="m-card p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="m-surface-2 border-b border-[var(--m-border)] font-black">
                  <tr>
                    <th className="px-4 py-3 text-right">الشهر</th>
                    <th className="px-4 py-3 text-center">الطلبات</th>
                    <th className="px-4 py-3 text-left">الحجم</th>
                    <th className="px-4 py-3 text-left">العمولات</th>
                    <th className="px-4 py-3 text-left">رسوم التسجيل</th>
                    <th className="px-4 py-3 text-left">صافي الربح</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--m-border)]">
                  {monthlyReport.months.map((m) => (
                    <tr key={m.monthKey}>
                      <td className="px-4 py-2.5 font-black">{m.label}</td>
                      <td className="px-4 py-2.5 text-center font-mono tabular-nums">{m.ordersCount}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums">{formatMoney(m.grossVolume)}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums">{formatMoney(m.ordersCommission)}</td>
                      <td className="px-4 py-2.5 text-left font-mono tabular-nums">{formatMoney(m.registrationFees)}</td>
                      <td className="px-4 py-2.5 text-left font-mono font-black text-[var(--m-orange-text)] tabular-nums">{formatMoney(m.netProfit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ANNUAL VIEW */}
      {periodMode === 'annual' && (
        <div className="space-y-4">
          <div className="m-card p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="m-surface-2 border-b border-[var(--m-border)] font-black">
                  <tr>
                    <th className="px-4 py-3 text-right">السنة</th>
                    <th className="px-4 py-3 text-center">الطلبات المكتملة</th>
                    <th className="px-4 py-3 text-left">حجم المبيعات (GMV)</th>
                    <th className="px-4 py-3 text-left">العمولات</th>
                    <th className="px-4 py-3 text-left">رسوم التسجيل</th>
                    <th className="px-4 py-3 text-left">صافي ربح المنصة</th>
                    <th className="px-4 py-3 text-left">مستحقات الكباتن</th>
                    <th className="px-4 py-3 text-left">صافي التجار</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--m-border)]">
                  {annualReport.map((a) => (
                    <tr key={a.year}>
                      <td className="px-4 py-3 font-black">{a.label}</td>
                      <td className="px-4 py-3 text-center font-mono tabular-nums">{a.ordersCount}</td>
                      <td className="px-4 py-3 text-left font-mono tabular-nums">{formatMoney(a.grossVolume)}</td>
                      <td className="px-4 py-3 text-left font-mono tabular-nums">{formatMoney(a.ordersCommission)}</td>
                      <td className="px-4 py-3 text-left font-mono tabular-nums">{formatMoney(a.registrationFees)}</td>
                      <td className="px-4 py-3 text-left font-mono font-black text-[var(--m-orange-text)] tabular-nums">{formatMoney(a.netProfit)}</td>
                      <td className="px-4 py-3 text-left font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatMoney(a.captainDues)}</td>
                      <td className="px-4 py-3 text-left font-mono tabular-nums">{formatMoney(a.merchantNet)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="text-[11px] m-muted px-1">
            تعريف صافي الربح: مجموع عمولات التوصيل وعمولات المتاجر ورسوم التسجيل من الطلبات المكتملة والحركات المالية الحقيقية فقط (الاستردادات الإجمالية للفترة المفلترة: {formatMoney(summary.totalRefunds)}، ولا تُحتسب الإيداعات/السحوبات/التحويلات الداخلية كربح للمنصة).
          </p>
        </div>
      )}
    </div>
  );
};
