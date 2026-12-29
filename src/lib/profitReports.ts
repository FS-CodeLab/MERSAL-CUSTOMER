import { Order, Profile, TopupRequest, WalletTransaction, WithdrawalRequest } from '../types';
import { roundMoney } from './pricing';

export interface WeeklyProfitBucket {
  weekKey: string;
  label: string;
  startIso: string;
  endIso: string;
  ordersCount: number;
  grossVolume: number;
  deliveryCommission: number;
  merchantCommission: number;
  ordersCommission: number;
  registrationFees: number;
  netProfit: number;
  captainDues: number;
  merchantNet: number;
  profitMarginPct: number;
}

export interface MonthlyProfitBucket {
  monthKey: string;
  label: string;
  ordersCount: number;
  grossVolume: number;
  deliveryCommission: number;
  merchantCommission: number;
  ordersCommission: number;
  registrationFees: number;
  netProfit: number;
  captainDues: number;
  merchantNet: number;
  avgOrderValue: number;
}

export interface SemiAnnualPeriodSummary {
  id: string;
  label: string;
  year: number;
  half: 1 | 2;
  startIso: string;
  endIso: string;
  ordersCount: number;
  grossVolume: number;
  deliveryCommission: number;
  merchantCommission: number;
  ordersCommission: number;
  registrationFees: number;
  netProfit: number;
  captainDues: number;
  merchantNet: number;
  avgOrderValue: number;
  profitMarginPct: number;
  months: MonthlyProfitBucket[];
}

export interface WeeklyProfitSummary {
  weeks: WeeklyProfitBucket[];
  totalOrders: number;
  totalGrossVolume: number;
  totalOrdersCommission: number;
  totalRegistrationFees: number;
  totalNetProfit: number;
  totalCaptainDues: number;
  totalMerchantNet: number;
  currentWeekProfit: number;
  previousWeekProfit: number;
  weekOverWeekPct: number | null;
  weekOverWeekDelta: number;
  bestWeekLabel: string;
  bestWeekProfit: number;
}

export interface ProfitReportFilters {
  dateFrom?: string;
  dateTo?: string;
  year?: number;
  half?: 'all' | '1' | '2';
  weekKey?: string;
  roleFilter?: 'all' | 'citizen' | 'captain' | 'merchant';
  entityId?: string; // specific citizenId / captainId / merchantId
  paymentMethod?: 'all' | 'wallet' | 'cash' | 'bank_transfer' | 'jawwal_pay' | 'palpay';
  orderStatus?: 'all' | 'completed' | 'cancelled' | 'active';
  settlementStatus?: 'all' | 'pending' | 'settled' | 'reversed';
  txType?: 'all' | 'topup' | 'withdrawal' | 'transfer' | 'registration_fee' | 'commission';
}

export interface PerformanceItem {
  id: string;
  name: string;
  ordersCount: number;
  volume: number;
  dues: number;
  commissionGenerated: number;
}

export interface AccountingSummaryMetrics {
  completedOrdersCount: number;
  cancelledOrdersCount: number;
  activeOrdersCount: number;
  totalDeposits: number;
  totalWithdrawals: number;
  totalRefunds: number;
  totalInternalTransfers: number;
  totalDeliveryFees: number;
  totalGrossVolume: number;
  totalCompanyCommissions: number;
  totalDeliveryCommission: number;
  totalMerchantCommission: number;
  totalRegistrationFees: number;
  totalCaptainDues: number;
  totalMerchantDues: number;
  netProfit: number;
  yoyNetProfitDelta: number | null;
  yoyNetProfitPct: number | null;
  revenueVsExpenses: Array<{ name: string; value: number; fill: string }>;
  commissionBreakdown: Array<{ name: string; value: number; fill: string }>;
  topCaptains: PerformanceItem[];
  topMerchants: PerformanceItem[];
}

function getOrderTimestamp(order: Order): Date | null {
  const raw = order.updatedAt || order.createdAt;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getTxTimestamp(tx: WalletTransaction): Date | null {
  if (!tx.createdAt) return null;
  const d = new Date(tx.createdAt);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseDateMs(raw?: string): number | null {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

function extractOrderFinancials(o: Order) {
  const gross = Math.max(0, Number(o.totalPrice) || 0);
  const deliveryFee =
    o.deliveryFee !== undefined
      ? Math.max(0, Number(o.deliveryFee) || 0)
      : Math.max(0, gross - Math.max(0, Number(o.productsSubtotal) || 0));
  const companyTotal = Math.max(0, Number(o.companyShare) || 0);
  const fromMerchant = Math.max(0, Number(o.companyFromMerchant) || 0);
  const fromDelivery =
    o.companyFromDelivery !== undefined
      ? Math.max(0, Number(o.companyFromDelivery) || 0)
      : Math.max(0, companyTotal - fromMerchant);
  const captainDues = Math.max(0, Number(o.captainShare) || 0);
  const merchantNet = Math.max(0, Number(o.merchantNet ?? o.merchantShare) || 0);
  return {
    gross,
    deliveryFee,
    companyTotal,
    fromMerchant,
    fromDelivery,
    captainDues,
    merchantNet,
  };
}

function shortDateAr(d: Date): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short' }).format(d);
  } catch {
    return d.toISOString().slice(5, 10);
  }
}

function monthLabelAr(year: number, monthIdx: number): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', { month: 'long' }).format(new Date(year, monthIdx, 1));
  } catch {
    return `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
  }
}

export function filterOrdersForReport(orders: Order[], filters: ProfitReportFilters = {}): Order[] {
  const fromMs = filters.dateFrom ? new Date(`${filters.dateFrom}T00:00:00`).getTime() : null;
  const toMs = filters.dateTo ? new Date(`${filters.dateTo}T23:59:59`).getTime() : null;

  return orders.filter((o) => {
    const d = getOrderTimestamp(o);
    if (!d) return false;
    const ms = d.getTime();
    if (fromMs !== null && ms < fromMs) return false;
    if (toMs !== null && ms > toMs) return false;
    if (filters.year && d.getFullYear() !== filters.year) return false;
    if (filters.half === '1' && d.getMonth() >= 6) return false;
    if (filters.half === '2' && d.getMonth() < 6) return false;
    if (filters.paymentMethod && filters.paymentMethod !== 'all' && o.paymentMethod !== filters.paymentMethod) {
      return false;
    }
    if (filters.orderStatus && filters.orderStatus !== 'all') {
      if (filters.orderStatus === 'active' && (o.status === 'completed' || o.status === 'cancelled')) return false;
      if (filters.orderStatus !== 'active' && o.status !== filters.orderStatus) return false;
    }
    if (filters.settlementStatus && filters.settlementStatus !== 'all') {
      const s = o.settlementStatus || (o.status === 'completed' ? 'settled' : 'pending');
      if (s !== filters.settlementStatus) return false;
    }
    if (filters.entityId) {
      const matches =
        o.citizenId === filters.entityId ||
        o.captainId === filters.entityId ||
        o.merchantId === filters.entityId;
      if (!matches) return false;
    }
    if (filters.roleFilter && filters.roleFilter !== 'all') {
      if (filters.roleFilter === 'captain' && !o.captainId) return false;
      if (filters.roleFilter === 'merchant' && !o.merchantId) return false;
    }
    return true;
  });
}

export function filterWalletTxsForReport(
  txs: WalletTransaction[],
  filters: ProfitReportFilters = {},
): WalletTransaction[] {
  const fromMs = filters.dateFrom ? new Date(`${filters.dateFrom}T00:00:00`).getTime() : null;
  const toMs = filters.dateTo ? new Date(`${filters.dateTo}T23:59:59`).getTime() : null;

  return txs.filter((tx) => {
    const d = getTxTimestamp(tx);
    if (!d) return false;
    const ms = d.getTime();
    if (fromMs !== null && ms < fromMs) return false;
    if (toMs !== null && ms > toMs) return false;
    if (filters.year && d.getFullYear() !== filters.year) return false;
    if (filters.half === '1' && d.getMonth() >= 6) return false;
    if (filters.half === '2' && d.getMonth() < 6) return false;
    if (filters.roleFilter && filters.roleFilter !== 'all' && tx.walletType && tx.walletType !== filters.roleFilter) {
      return false;
    }
    if (filters.entityId && tx.ownerId !== filters.entityId && tx.walletId !== filters.entityId) {
      return false;
    }
    if (filters.txType && filters.txType !== 'all') {
      if (filters.txType === 'transfer' && tx.type !== 'transfer_in' && tx.type !== 'transfer_out') return false;
      if (filters.txType === 'commission' && tx.type !== 'company_commission') return false;
      if (filters.txType === 'topup' && tx.type !== 'topup') return false;
      if (filters.txType === 'withdrawal' && tx.type !== 'withdrawal') return false;
      if (filters.txType === 'registration_fee' && tx.type !== 'registration_fee') return false;
    }
    return true;
  });
}

/**
 * Builds a comprehensive accounting metrics summary from real Firestore records.
 */
export function buildFilteredAccountingSummary(
  orders: Order[],
  walletTxs: WalletTransaction[],
  topups: TopupRequest[] = [],
  withdrawals: WithdrawalRequest[] = [],
  profiles: Profile[] = [],
  filters: ProfitReportFilters = {},
  now: Date = new Date(),
): AccountingSummaryMetrics {
  const filteredOrders = filterOrdersForReport(orders, filters);
  const filteredTxs = filterWalletTxsForReport(walletTxs, filters);

  const fromMs = filters.dateFrom ? new Date(`${filters.dateFrom}T00:00:00`).getTime() : null;
  const toMs = filters.dateTo ? new Date(`${filters.dateTo}T23:59:59`).getTime() : null;

  const inDateRange = (iso?: string): boolean => {
    const ms = parseDateMs(iso);
    if (ms === null) return false;
    const d = new Date(ms);
    if (fromMs !== null && ms < fromMs) return false;
    if (toMs !== null && ms > toMs) return false;
    if (filters.year && d.getFullYear() !== filters.year) return false;
    if (filters.half === '1' && d.getMonth() >= 6) return false;
    if (filters.half === '2' && d.getMonth() < 6) return false;
    return true;
  };

  const completed = filteredOrders.filter((o) => o.status === 'completed');
  const cancelled = filteredOrders.filter((o) => o.status === 'cancelled');
  const active = filteredOrders.filter((o) => o.status !== 'completed' && o.status !== 'cancelled');

  let totalGrossVolume = 0;
  let totalDeliveryFees = 0;
  let totalCompanyCommissions = 0;
  let totalDeliveryCommission = 0;
  let totalMerchantCommission = 0;
  let totalCaptainDues = 0;
  let totalMerchantDues = 0;

  const captainMap = new Map<string, PerformanceItem>();
  const merchantMap = new Map<string, PerformanceItem>();
  const profileNameMap = new Map(profiles.map((p) => [p.uid, p.fullName]));

  for (const o of completed) {
    const fin = extractOrderFinancials(o);
    totalGrossVolume = roundMoney(totalGrossVolume + fin.gross);
    totalDeliveryFees = roundMoney(totalDeliveryFees + fin.deliveryFee);
    totalCompanyCommissions = roundMoney(totalCompanyCommissions + fin.companyTotal);
    totalDeliveryCommission = roundMoney(totalDeliveryCommission + fin.fromDelivery);
    totalMerchantCommission = roundMoney(totalMerchantCommission + fin.fromMerchant);
    totalCaptainDues = roundMoney(totalCaptainDues + fin.captainDues);
    totalMerchantDues = roundMoney(totalMerchantDues + fin.merchantNet);

    if (o.captainId) {
      const prev = captainMap.get(o.captainId) || {
        id: o.captainId,
        name: o.captainName || profileNameMap.get(o.captainId) || o.captainId.slice(0, 8),
        ordersCount: 0,
        volume: 0,
        dues: 0,
        commissionGenerated: 0,
      };
      prev.ordersCount += 1;
      prev.volume = roundMoney(prev.volume + fin.deliveryFee);
      prev.dues = roundMoney(prev.dues + fin.captainDues);
      prev.commissionGenerated = roundMoney(prev.commissionGenerated + fin.fromDelivery);
      captainMap.set(o.captainId, prev);
    }

    if (o.merchantId) {
      const prev = merchantMap.get(o.merchantId) || {
        id: o.merchantId,
        name: o.merchantName || o.merchantId.slice(0, 8),
        ordersCount: 0,
        volume: 0,
        dues: 0,
        commissionGenerated: 0,
      };
      prev.ordersCount += 1;
      prev.volume = roundMoney(prev.volume + fin.gross);
      prev.dues = roundMoney(prev.dues + fin.merchantNet);
      prev.commissionGenerated = roundMoney(prev.commissionGenerated + fin.fromMerchant);
      merchantMap.set(o.merchantId, prev);
    }
  }

  // Deposits from approved topups OR topup ledger entries (use max/ledger to prevent double-count)
  const topupsApproved = topups
    .filter((t) => t.status === 'approved' && inDateRange(t.updatedAt || t.createdAt))
    .filter((t) => !filters.entityId || t.userId === filters.entityId)
    .filter((t) => !filters.paymentMethod || filters.paymentMethod === 'all' || t.paymentMethod === filters.paymentMethod)
    .reduce((s, t) => roundMoney(s + (Number(t.amount) || 0)), 0);

  const ledgerDeposits = filteredTxs
    .filter((t) => t.type === 'topup')
    .reduce((s, t) => roundMoney(s + (Number(t.amount) || 0)), 0);
  const totalDeposits = roundMoney(Math.max(topupsApproved, ledgerDeposits));

  const withdrawalsCompleted = withdrawals
    .filter((w) => ['approved', 'completed'].includes(w.status) && inDateRange(w.updatedAt || w.createdAt))
    .filter((w) => !filters.entityId || w.userId === filters.entityId)
    .filter((w) => !filters.paymentMethod || filters.paymentMethod === 'all' || w.payoutMethod === filters.paymentMethod)
    .reduce((s, w) => roundMoney(s + (Number(w.amount) || 0)), 0);

  const ledgerWithdrawals = filteredTxs
    .filter((t) => t.type === 'withdrawal')
    .reduce((s, t) => roundMoney(s + (Number(t.amount) || 0)), 0);
  const totalWithdrawals = roundMoney(Math.max(withdrawalsCompleted, ledgerWithdrawals));

  // Count transfer_out side only to avoid double-counting paired internal transfers
  const transferOuts = filteredTxs
    .filter((t) => t.type === 'transfer_out')
    .reduce((s, t) => roundMoney(s + (Number(t.amount) || 0)), 0);
  const transferIns = filteredTxs
    .filter((t) => t.type === 'transfer_in')
    .reduce((s, t) => roundMoney(s + (Number(t.amount) || 0)), 0);
  const totalInternalTransfers = roundMoney(transferOuts > 0 ? transferOuts : transferIns);

  const totalRegistrationFees = filteredTxs
    .filter((t) => t.type === 'registration_fee')
    .reduce((s, t) => roundMoney(s + (Number(t.amount) || 0)), 0);

  const totalRefunds = filteredTxs
    .filter((t) => t.type === 'refund')
    .reduce((s, t) => roundMoney(s + (Number(t.amount) || 0)), 0);

  // Net profit definition: platform delivery commissions + merchant commissions + registration fees
  // (deposits, withdrawals, refunds, and internal transfers are balance-sheet flows, not platform revenue)
  const netProfit = roundMoney(totalCompanyCommissions + totalRegistrationFees);

  // YoY comparison for selected year (defaults to current year)
  const targetYear = filters.year || now.getFullYear();
  const prevYear = targetYear - 1;
  const yearProfit = (yr: number): number => {
    const oSum = orders
      .filter((o) => o.status === 'completed')
      .filter((o) => {
        const d = getOrderTimestamp(o);
        return d && d.getFullYear() === yr;
      })
      .reduce((s, o) => roundMoney(s + extractOrderFinancials(o).companyTotal), 0);
    const regSum = walletTxs
      .filter((t) => t.type === 'registration_fee')
      .filter((t) => {
        const d = getTxTimestamp(t);
        return d && d.getFullYear() === yr;
      })
      .reduce((s, t) => roundMoney(s + (Number(t.amount) || 0)), 0);
    return roundMoney(oSum + regSum);
  };
  const thisYearProfit = yearProfit(targetYear);
  const lastYearProfit = yearProfit(prevYear);
  const yoyNetProfitDelta = lastYearProfit > 0 ? roundMoney(thisYearProfit - lastYearProfit) : null;
  const yoyNetProfitPct =
    lastYearProfit > 0 ? roundMoney(((thisYearProfit - lastYearProfit) / lastYearProfit) * 100) : null;

  return {
    completedOrdersCount: completed.length,
    cancelledOrdersCount: cancelled.length,
    activeOrdersCount: active.length,
    totalDeposits,
    totalWithdrawals,
    totalRefunds,
    totalInternalTransfers,
    totalDeliveryFees,
    totalGrossVolume,
    totalCompanyCommissions,
    totalDeliveryCommission,
    totalMerchantCommission,
    totalRegistrationFees,
    totalCaptainDues,
    totalMerchantDues,
    netProfit,
    yoyNetProfitDelta,
    yoyNetProfitPct,
    revenueVsExpenses: [
      { name: 'صافي أرباح المنصة', value: netProfit, fill: '#C2410C' },
      { name: 'مستحقات الكباتن', value: totalCaptainDues, fill: '#1D3E6E' },
      { name: 'مستحقات التجار', value: totalMerchantDues, fill: '#B48A2C' },
      { name: 'الإيداعات المعتمدة', value: totalDeposits, fill: '#059669' },
      { name: 'السحوبات المصروفة', value: totalWithdrawals, fill: '#E11D48' },
    ],
    commissionBreakdown: [
      { name: 'عمولة التوصيل', value: totalDeliveryCommission, fill: '#1D3E6E' },
      { name: 'عمولة المتاجر', value: totalMerchantCommission, fill: '#C2410C' },
      { name: 'رسوم التسجيل', value: totalRegistrationFees, fill: '#B48A2C' },
    ],
    topCaptains: [...captainMap.values()].sort((a, b) => b.dues - a.dues).slice(0, 6),
    topMerchants: [...merchantMap.values()].sort((a, b) => b.volume - a.volume).slice(0, 6),
  };
}

/**
 * Builds a rolling weekly profit report (default 12 weeks) strictly from
 * completed orders and registration_fee wallet transactions.
 */
export function buildWeeklyProfitReport(
  orders: Order[],
  walletTxs: WalletTransaction[],
  weeksCount = 12,
  now: Date = new Date(),
): WeeklyProfitSummary {
  const count = Math.max(2, Math.min(26, weeksCount));
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  // Align current week start to Saturday (start of week in Palestine/Arab region)
  const currentWeekStart = new Date(now);
  currentWeekStart.setHours(0, 0, 0, 0);
  const day = currentWeekStart.getDay(); // 0=Sun..6=Sat
  const offsetToSaturday = (day + 1) % 7;
  currentWeekStart.setDate(currentWeekStart.getDate() - offsetToSaturday);

  const weeks: WeeklyProfitBucket[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const start = new Date(currentWeekStart);
    start.setDate(start.getDate() - i * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    end.setHours(23, 59, 59, 999);
    const weekKey = start.toISOString().slice(0, 10);
    weeks.push({
      weekKey,
      label: `${shortDateAr(start)} - ${shortDateAr(end)}`,
      startIso: start.toISOString(),
      endIso: end.toISOString(),
      ordersCount: 0,
      grossVolume: 0,
      deliveryCommission: 0,
      merchantCommission: 0,
      ordersCommission: 0,
      registrationFees: 0,
      netProfit: 0,
      captainDues: 0,
      merchantNet: 0,
      profitMarginPct: 0,
    });
  }

  const completed = orders.filter((o) => o.status === 'completed');
  for (const o of completed) {
    const d = getOrderTimestamp(o);
    if (!d) continue;
    const ms = d.getTime();
    const bucket = weeks.find((w) => ms >= new Date(w.startIso).getTime() && ms <= new Date(w.endIso).getTime());
    if (!bucket) continue;
    const fin = extractOrderFinancials(o);
    bucket.ordersCount += 1;
    bucket.grossVolume = roundMoney(bucket.grossVolume + fin.gross);
    bucket.deliveryCommission = roundMoney(bucket.deliveryCommission + fin.fromDelivery);
    bucket.merchantCommission = roundMoney(bucket.merchantCommission + fin.fromMerchant);
    bucket.ordersCommission = roundMoney(bucket.ordersCommission + fin.companyTotal);
    bucket.captainDues = roundMoney(bucket.captainDues + fin.captainDues);
    bucket.merchantNet = roundMoney(bucket.merchantNet + fin.merchantNet);
  }

  for (const tx of walletTxs) {
    if (tx.type !== 'registration_fee') continue;
    const d = getTxTimestamp(tx);
    if (!d) continue;
    const ms = d.getTime();
    const bucket = weeks.find((w) => ms >= new Date(w.startIso).getTime() && ms <= new Date(w.endIso).getTime());
    if (!bucket) continue;
    bucket.registrationFees = roundMoney(bucket.registrationFees + (Number(tx.amount) || 0));
  }

  let bestWeekLabel = '—';
  let bestWeekProfit = 0;
  for (const w of weeks) {
    w.netProfit = roundMoney(w.ordersCommission + w.registrationFees);
    w.profitMarginPct = w.grossVolume > 0 ? roundMoney((w.netProfit / w.grossVolume) * 100) : 0;
    if (w.netProfit > bestWeekProfit) {
      bestWeekProfit = w.netProfit;
      bestWeekLabel = w.label;
    }
  }

  const totalOrders = weeks.reduce((s, w) => s + w.ordersCount, 0);
  const totalGrossVolume = roundMoney(weeks.reduce((s, w) => s + w.grossVolume, 0));
  const totalOrdersCommission = roundMoney(weeks.reduce((s, w) => s + w.ordersCommission, 0));
  const totalRegistrationFees = roundMoney(weeks.reduce((s, w) => s + w.registrationFees, 0));
  const totalNetProfit = roundMoney(totalOrdersCommission + totalRegistrationFees);
  const totalCaptainDues = roundMoney(weeks.reduce((s, w) => s + w.captainDues, 0));
  const totalMerchantNet = roundMoney(weeks.reduce((s, w) => s + w.merchantNet, 0));

  const currentWeekProfit = weeks[weeks.length - 1]?.netProfit ?? 0;
  const previousWeekProfit = weeks[weeks.length - 2]?.netProfit ?? 0;
  const weekOverWeekDelta = roundMoney(currentWeekProfit - previousWeekProfit);
  const weekOverWeekPct =
    previousWeekProfit > 0
      ? roundMoney((weekOverWeekDelta / previousWeekProfit) * 100)
      : null;

  return {
    weeks,
    totalOrders,
    totalGrossVolume,
    totalOrdersCommission,
    totalRegistrationFees,
    totalNetProfit,
    totalCaptainDues,
    totalMerchantNet,
    currentWeekProfit,
    previousWeekProfit,
    weekOverWeekPct,
    weekOverWeekDelta,
    bestWeekLabel,
    bestWeekProfit,
  };
}

function buildHalfYearBucket(
  year: number,
  half: 1 | 2,
  completedOrders: Order[],
  regTxs: WalletTransaction[],
): SemiAnnualPeriodSummary {
  const startMonth = half === 1 ? 0 : 6;
  const endMonth = half === 1 ? 5 : 11;
  const start = new Date(year, startMonth, 1, 0, 0, 0, 0);
  const end = new Date(year, endMonth + 1, 0, 23, 59, 59, 999);

  const months: MonthlyProfitBucket[] = [];
  for (let m = startMonth; m <= endMonth; m++) {
    months.push({
      monthKey: `${year}-${String(m + 1).padStart(2, '0')}`,
      label: monthLabelAr(year, m),
      ordersCount: 0,
      grossVolume: 0,
      deliveryCommission: 0,
      merchantCommission: 0,
      ordersCommission: 0,
      registrationFees: 0,
      netProfit: 0,
      captainDues: 0,
      merchantNet: 0,
      avgOrderValue: 0,
    });
  }

  for (const o of completedOrders) {
    const d = getOrderTimestamp(o);
    if (!d || d < start || d > end) continue;
    const mIdx = d.getMonth() - startMonth;
    const bucket = months[mIdx];
    if (!bucket) continue;
    const fin = extractOrderFinancials(o);
    bucket.ordersCount += 1;
    bucket.grossVolume = roundMoney(bucket.grossVolume + fin.gross);
    bucket.deliveryCommission = roundMoney(bucket.deliveryCommission + fin.fromDelivery);
    bucket.merchantCommission = roundMoney(bucket.merchantCommission + fin.fromMerchant);
    bucket.ordersCommission = roundMoney(bucket.ordersCommission + fin.companyTotal);
    bucket.captainDues = roundMoney(bucket.captainDues + fin.captainDues);
    bucket.merchantNet = roundMoney(bucket.merchantNet + fin.merchantNet);
  }

  for (const tx of regTxs) {
    const d = getTxTimestamp(tx);
    if (!d || d < start || d > end) continue;
    const mIdx = d.getMonth() - startMonth;
    const bucket = months[mIdx];
    if (!bucket) continue;
    bucket.registrationFees = roundMoney(bucket.registrationFees + (Number(tx.amount) || 0));
  }

  for (const b of months) {
    b.netProfit = roundMoney(b.ordersCommission + b.registrationFees);
    b.avgOrderValue = b.ordersCount > 0 ? roundMoney(b.grossVolume / b.ordersCount) : 0;
  }

  const ordersCount = months.reduce((s, m) => s + m.ordersCount, 0);
  const grossVolume = roundMoney(months.reduce((s, m) => s + m.grossVolume, 0));
  const deliveryCommission = roundMoney(months.reduce((s, m) => s + m.deliveryCommission, 0));
  const merchantCommission = roundMoney(months.reduce((s, m) => s + m.merchantCommission, 0));
  const ordersCommission = roundMoney(months.reduce((s, m) => s + m.ordersCommission, 0));
  const registrationFees = roundMoney(months.reduce((s, m) => s + m.registrationFees, 0));
  const netProfit = roundMoney(ordersCommission + registrationFees);
  const captainDues = roundMoney(months.reduce((s, m) => s + m.captainDues, 0));
  const merchantNet = roundMoney(months.reduce((s, m) => s + m.merchantNet, 0));

  return {
    id: `${year}-H${half}`,
    label: half === 1 ? `النصف الأول ${year} (يناير – يونيو)` : `النصف الثاني ${year} (يوليو – ديسمبر)`,
    year,
    half,
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    ordersCount,
    grossVolume,
    deliveryCommission,
    merchantCommission,
    ordersCommission,
    registrationFees,
    netProfit,
    captainDues,
    merchantNet,
    avgOrderValue: ordersCount > 0 ? roundMoney(grossVolume / ordersCount) : 0,
    profitMarginPct: grossVolume > 0 ? roundMoney((netProfit / grossVolume) * 100) : 0,
    months,
  };
}

/**
 * Builds current and previous half-year (semi-annual) profit summaries with
 * 6-month breakdowns from real completed orders and registration_fee transactions.
 */
export function buildSemiAnnualProfitReport(
  orders: Order[],
  walletTxs: WalletTransaction[],
  now: Date = new Date(),
  overrideYear?: number,
): {
  currentHalf: SemiAnnualPeriodSummary;
  previousHalf: SemiAnnualPeriodSummary;
  halfOverHalfPct: number | null;
  halfOverHalfDelta: number;
} {
  const year = overrideYear || now.getFullYear();
  const currentHalfNum: 1 | 2 = overrideYear ? 2 : now.getMonth() < 6 ? 1 : 2;
  const prevYear = overrideYear ? overrideYear : currentHalfNum === 1 ? year - 1 : year;
  const prevHalfNum: 1 | 2 = overrideYear ? 1 : currentHalfNum === 1 ? 2 : 1;

  const completedOrders = orders.filter((o) => o.status === 'completed');
  const regTxs = walletTxs.filter((t) => t.type === 'registration_fee');

  const currentHalf = buildHalfYearBucket(year, currentHalfNum, completedOrders, regTxs);
  const previousHalf = buildHalfYearBucket(prevYear, prevHalfNum, completedOrders, regTxs);

  const halfOverHalfDelta = roundMoney(currentHalf.netProfit - previousHalf.netProfit);
  const halfOverHalfPct =
    previousHalf.netProfit > 0
      ? roundMoney((halfOverHalfDelta / previousHalf.netProfit) * 100)
      : null;

  return { currentHalf, previousHalf, halfOverHalfPct, halfOverHalfDelta };
}

export interface DailyProfitBucket {
  dayKey: string;
  label: string;
  ordersCount: number;
  grossVolume: number;
  ordersCommission: number;
  registrationFees: number;
  netProfit: number;
  captainDues: number;
  merchantNet: number;
}

export function buildDailyProfitReport(
  orders: Order[],
  walletTxs: WalletTransaction[],
  daysCount = 14,
  now: Date = new Date(),
): {
  days: DailyProfitBucket[];
  totalOrders: number;
  totalNetProfit: number;
  todayProfit: number;
} {
  const count = Math.max(7, Math.min(60, daysCount));
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  const buckets: DailyProfitBucket[] = [];
  const map = new Map<string, DailyProfitBucket>();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(end);
    d.setDate(end.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const bucket: DailyProfitBucket = {
      dayKey: key,
      label: shortDateAr(d),
      ordersCount: 0,
      grossVolume: 0,
      ordersCommission: 0,
      registrationFees: 0,
      netProfit: 0,
      captainDues: 0,
      merchantNet: 0,
    };
    buckets.push(bucket);
    map.set(key, bucket);
  }
  for (const o of orders) {
    if (o.status !== 'completed') continue;
    const d = getOrderTimestamp(o);
    if (!d) continue;
    const b = map.get(d.toISOString().slice(0, 10));
    if (!b) continue;
    const fin = extractOrderFinancials(o);
    b.ordersCount += 1;
    b.grossVolume = roundMoney(b.grossVolume + fin.gross);
    b.ordersCommission = roundMoney(b.ordersCommission + fin.companyTotal);
    b.captainDues = roundMoney(b.captainDues + fin.captainDues);
    b.merchantNet = roundMoney(b.merchantNet + fin.merchantNet);
  }
  for (const tx of walletTxs) {
    if (tx.type !== 'registration_fee') continue;
    const d = getTxTimestamp(tx);
    if (!d) continue;
    const b = map.get(d.toISOString().slice(0, 10));
    if (!b) continue;
    b.registrationFees = roundMoney(b.registrationFees + (Number(tx.amount) || 0));
  }
  for (const b of buckets) {
    b.netProfit = roundMoney(b.ordersCommission + b.registrationFees);
  }
  const totalOrders = buckets.reduce((s, b) => s + b.ordersCount, 0);
  const totalNetProfit = roundMoney(buckets.reduce((s, b) => s + b.netProfit, 0));
  const todayProfit = buckets[buckets.length - 1]?.netProfit ?? 0;
  return { days: buckets, totalOrders, totalNetProfit, todayProfit };
}

export function buildMonthlyProfitReport(
  orders: Order[],
  walletTxs: WalletTransaction[],
  year: number = new Date().getFullYear(),
): {
  year: number;
  months: MonthlyProfitBucket[];
  totalOrders: number;
  totalGrossVolume: number;
  totalNetProfit: number;
} {
  const completedOrders = orders.filter((o) => o.status === 'completed');
  const regTxs = walletTxs.filter((t) => t.type === 'registration_fee');
  const h1 = buildHalfYearBucket(year, 1, completedOrders, regTxs);
  const h2 = buildHalfYearBucket(year, 2, completedOrders, regTxs);
  const months = [...h1.months, ...h2.months];
  return {
    year,
    months,
    totalOrders: h1.ordersCount + h2.ordersCount,
    totalGrossVolume: roundMoney(h1.grossVolume + h2.grossVolume),
    totalNetProfit: roundMoney(h1.netProfit + h2.netProfit),
  };
}

export interface AnnualProfitBucket {
  year: number;
  label: string;
  ordersCount: number;
  grossVolume: number;
  ordersCommission: number;
  registrationFees: number;
  netProfit: number;
  captainDues: number;
  merchantNet: number;
}

export function buildAnnualProfitReport(
  orders: Order[],
  walletTxs: WalletTransaction[],
  yearsCount = 3,
  now: Date = new Date(),
): AnnualProfitBucket[] {
  const currentYear = now.getFullYear();
  const completedOrders = orders.filter((o) => o.status === 'completed');
  const regTxs = walletTxs.filter((t) => t.type === 'registration_fee');
  const result: AnnualProfitBucket[] = [];
  for (let i = yearsCount - 1; i >= 0; i--) {
    const yr = currentYear - i;
    const h1 = buildHalfYearBucket(yr, 1, completedOrders, regTxs);
    const h2 = buildHalfYearBucket(yr, 2, completedOrders, regTxs);
    result.push({
      year: yr,
      label: `${yr}`,
      ordersCount: h1.ordersCount + h2.ordersCount,
      grossVolume: roundMoney(h1.grossVolume + h2.grossVolume),
      ordersCommission: roundMoney(h1.ordersCommission + h2.ordersCommission),
      registrationFees: roundMoney(h1.registrationFees + h2.registrationFees),
      netProfit: roundMoney(h1.netProfit + h2.netProfit),
      captainDues: roundMoney(h1.captainDues + h2.captainDues),
      merchantNet: roundMoney(h1.merchantNet + h2.merchantNet),
    });
  }
  return result;
}

