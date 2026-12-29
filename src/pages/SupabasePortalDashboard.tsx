import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, RefreshCw, Wallet, Package, Bike, Store, ShieldCheck, Activity, Plus, Power, Clock3, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { getPortalOrders, getOwnedMerchant, setCaptainAvailability, saveMerchantProduct, createCitizenOrder, getMyCaptainDispatchOffers, acceptCaptainDispatchOffer, cancelCitizenOrder, createManualTopupRequest, createWithdrawalRequest, advanceCaptainOrderStatus, getApprovedRestaurants, getRestaurantMenu, createRestaurantOrder, acceptRestaurantOrder } from '../services/supabasePortalData';
import { useToast } from '../context/ToastContext';
import { PWAInstallButton } from '../components/PWAInstallButton';
import type { PortalKind } from './PortalAuthPage';
import type { Wallet } from '../types';

type Row = Record<string, any>;
const META: Record<PortalKind, { title: string; subtitle: string; icon: React.ElementType; theme: string }> = {
  customer: { title: 'بوابة المواطن', subtitle: 'طلباتك ومحفظتك وخدمات مِرسال', icon: Package, theme: 'customer' },
  captain: { title: 'بوابة الكابتن', subtitle: 'الطلبات والتوفر والأرباح', icon: Bike, theme: 'captain' },
  merchant: { title: 'بوابة التاجر', subtitle: 'متجرك ومنتجاتك والطلبات', icon: Store, theme: 'merchant' },
  admin: { title: 'مركز القيادة والإدارة', subtitle: 'مراقبة وتشغيل منظومة مِرسال', icon: ShieldCheck, theme: 'admin' },
};
const money = (v: unknown) => `${Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ₪`;
const statusName: Record<string, string> = { awaiting_merchant: 'بانتظار قبول المطعم', pending: 'بانتظار المعالجة', searching_captain: 'جارٍ البحث عن كابتن', offered: 'تم إرسال عروض', accepted: 'تم قبول الطلب', picked_up: 'تم الاستلام', on_the_way: 'في الطريق', delivered: 'تم التسليم', completed: 'مكتمل', cancelled: 'ملغي', disputed: 'قيد المراجعة' };

export const SupabasePortalDashboard: React.FC<{ portal: PortalKind }> = ({ portal }) => {
  const { user, profile, logout, refreshProfile, isAdmin, zones } = useAuth();
  const [portalWallet, setPortalWallet] = useState<Wallet | null>(null);
  const { showToast } = useToast();
  const meta = META[portal]; const Icon = meta.icon;
  const [orders, setOrders] = useState<Row[]>([]); const [merchant, setMerchant] = useState<Row | null>(null);
  const [restaurants, setRestaurants] = useState<Row[]>([]); const [restaurantMenu, setRestaurantMenu] = useState<Row[]>([]); const [selectedRestaurant, setSelectedRestaurant] = useState(''); const [restaurantCart, setRestaurantCart] = useState<Record<string, number>>({}); const [restaurantDistance, setRestaurantDistance] = useState('5'); const [restaurantDropoff, setRestaurantDropoff] = useState(''); const [restaurantNote, setRestaurantNote] = useState(''); const [auditLogs, setAuditLogs] = useState<Row[]>([]);
  const [offers, setOffers] = useState<Row[]>([]);
  const [captainApps, setCaptainApps] = useState<Row[]>([]); const [merchantApps, setMerchantApps] = useState<Row[]>([]);
  const [topupRequests, setTopupRequests] = useState<Row[]>([]); const [withdrawalRequests, setWithdrawalRequests] = useState<Row[]>([]);
  const [supportTickets, setSupportTickets] = useState<Row[]>([]); const [supportReplies, setSupportReplies] = useState<Record<string, string>>({});
  const [orderZone, setOrderZone] = useState(''); const [pickupAddress, setPickupAddress] = useState(''); const [dropoffAddress, setDropoffAddress] = useState(''); const [orderDistance, setOrderDistance] = useState('5'); const [orderDescription, setOrderDescription] = useState('');
  const [products, setProducts] = useState<Row[]>([]); const [activity, setActivity] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false); const [captainOnline, setCaptainOnline] = useState(Boolean(profile?.captainAvailable));
  const [productName, setProductName] = useState(''); const [productPrice, setProductPrice] = useState('');
  const [topupAmount, setTopupAmount] = useState(''); const [topupRef, setTopupRef] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState(''); const [withdrawAccount, setWithdrawAccount] = useState('');
  const [metrics, setMetrics] = useState({ users: 0, orders: 0, pendingCaptains: 0, pendingMerchants: 0 });

  const load = useCallback(async () => {
    if (!user || !profile) return;
    setBusy(true);
    try {
      if (portal === 'customer') { setRestaurants(await getApprovedRestaurants() as Row[]); }
      if (portal !== 'admin') {
        const role = portal === 'customer' ? 'citizen' : portal;
        const rows = await getPortalOrders(role as 'citizen' | 'captain' | 'merchant', 80);
        setOrders(rows as Row[]);
      }
      if (portal === 'captain') setOffers(await getMyCaptainDispatchOffers(40) as Row[]);
      if (portal === 'merchant') {
        const own = await getOwnedMerchant(); setMerchant(own as Row | null);
        if (own?.id) {
          const { data, error } = await supabase.from('merchant_products').select('*').eq('merchant_id', own.id).order('created_at', { ascending: false }).limit(80);
          if (error) throw error; setProducts(data || []);
        }
      }
      if (portal !== 'admin') {
        const walletType = portal === 'customer' ? 'citizen' : portal;
        const { data: walletRow, error: walletError } = await supabase.from('wallets').select('*').eq('owner_id', user.id).eq('wallet_type', walletType).maybeSingle();
        if (walletError) throw walletError;
        const mapped = walletRow ? { id: walletRow.id, ownerId: walletRow.owner_id, ownerName: profile.fullName, ownerPhone: profile.phone, walletType: walletRow.wallet_type, balance: Number(walletRow.balance || 0), totalCredited: Number(walletRow.total_credited || 0), totalDebited: Number(walletRow.total_debited || 0), currency: walletRow.currency || 'ILS', updatedAt: walletRow.updated_at } as Wallet : null;
        setPortalWallet(mapped);
        if (walletRow?.id) { const { data, error } = await supabase.from('wallet_transactions').select('*').eq('wallet_id', walletRow.id).order('created_at', { ascending: false }).limit(12); if (error) throw error; setActivity(data || []); } else setActivity([]);
      }
      if (portal === 'admin' && isAdmin) {
        const count = async (table: string, filter?: [string, string]) => {
          let q = supabase.from(table).select('id', { count: 'exact', head: true });
          if (filter) q = q.eq(filter[0], filter[1]);
          const { count: n, error } = await q; if (error) throw error; return n || 0;
        };
        const [users, totalOrders, pc, pm] = await Promise.all([
          count('profiles'), count('orders'), count('captain_applications', ['status', 'pending']), count('merchant_applications', ['status', 'pending']),
        ]);
        setMetrics({ users, orders: totalOrders, pendingCaptains: pc, pendingMerchants: pm });
        const [captains, merchants] = await Promise.all([
          supabase.from('captain_applications').select('id,full_name,phone,vehicle_type,plate_number,requested_zone_ids,created_at').eq('status','pending').order('created_at',{ascending:false}).limit(50),
          supabase.from('merchant_applications').select('id,business_name,business_type,phone,zone_id,address,created_at').eq('status','pending').order('created_at',{ascending:false}).limit(50),
        ]);
        if (captains.error) throw captains.error; if (merchants.error) throw merchants.error;
        setCaptainApps(captains.data || []); setMerchantApps(merchants.data || []);
        const [topups, withdrawals, tickets] = await Promise.all([
          supabase.from('topup_requests').select('id,user_id,amount,payment_method,reference_number,status,created_at,wallet_id').eq('status','pending').order('created_at',{ascending:false}).limit(50),
          supabase.from('withdrawal_requests').select('id,user_id,amount,payout_method,account_details,status,created_at,wallet_id,payout_state,provider_reference,payout_message').in('status',['pending','approved']).neq('payout_state','paid').order('created_at',{ascending:false}).limit(50),
          supabase.from('support_tickets').select('id,user_id,subject,message,category,order_code,status,admin_reply,created_at').in('status',['open','in_progress']).order('created_at',{ascending:false}).limit(50),
        ]);
        if (topups.error) throw topups.error; if (withdrawals.error) throw withdrawals.error; if (tickets.error) throw tickets.error;
        setTopupRequests(topups.data || []); setWithdrawalRequests(withdrawals.data || []); setSupportTickets(tickets.data || []);
        const { data: audit, error: auditError } = await supabase.from('audit_logs').select('id,actor_id,action,target_type,target_id,details,created_at').order('created_at',{ascending:false}).limit(30);
        if (auditError) throw auditError; setAuditLogs(audit || []);
      }
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذّر تحميل بيانات Supabase.', 'error'); }
    finally { setBusy(false); }
  }, [user?.id, profile?.uid, portal, isAdmin, showToast]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!orderZone && zones.length) setOrderZone(zones.find(z => z.isActive)?.id || zones[0].id); }, [orderZone, zones]);
  useEffect(() => {
    if (!user) return;
    const channel = supabase.channel(`portal-live-${portal}-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wallets', filter: `owner_id=eq.${user.id}` }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user?.id, portal, load, refreshProfile]);

  const pendingOrders = useMemo(() => orders.filter(o => !['completed', 'cancelled'].includes(o.status)).length, [orders]);
  const reviewFinancialRequest = async (table: 'topup_requests' | 'withdrawal_requests', id: string, status: 'approved' | 'rejected') => {
    if (!user || !isAdmin) return;
    try { const { error } = await supabase.from(table).update({ status, reviewed_by: user.id, review_note: status === 'approved' ? 'تم الاعتماد من لوحة الإدارة.' : 'تم الرفض من لوحة الإدارة.' }).eq('id', id);
      if (error) throw error; showToast(table === 'topup_requests' && status === 'approved' ? 'تم اعتماد الشحن وإضافة الرصيد ذرياً.' : 'تم تحديث حالة الطلب.', 'success'); await load();
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذرت معالجة الطلب المالي.', 'error'); }
  };
  const dispatchPayout = async (id: string) => {
    if (!user || !isAdmin) return;
    try {
      const { data, error } = await supabase.functions.invoke('payout-gateway', { body: { action: 'dispatch', withdrawal_id: id } });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      showToast(data?.payout_state === 'paid' ? 'أكد المزوّد نجاح الصرف وتم تحديث الطلب.' : 'قبل المزوّد الطلب أو ما زال قيد المعالجة؛ لن نعتبره مدفوعاً حتى يصل تأكيد النجاح.', 'success');
      await load();
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذر إرسال طلب الصرف.', 'error'); }
  };
  const reviewApplication = async (table: 'captain_applications' | 'merchant_applications', id: string, status: 'approved' | 'rejected') => {
    if (!user || !isAdmin) return;
    try { const { error } = await supabase.from(table).update({ status, reviewed_by: user.id, review_note: status === 'approved' ? 'تم الاعتماد من لوحة الإدارة.' : 'تم رفض الطلب من لوحة الإدارة.' }).eq('id', id);
      if (error) throw error; showToast(status === 'approved' ? 'تم اعتماد الطلب.' : 'تم رفض الطلب.', 'success'); await load(); await refreshProfile();
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذرت مراجعة الطلب.', 'error'); }
  };
  const replyToSupportTicket = async (id: string) => {
    if (!user || !isAdmin) return;
    const reply = (supportReplies[id] || '').trim();
    if (!reply) { showToast('اكتب رد الإدارة أولاً.', 'error'); return; }
    try {
      const { error } = await supabase.from('support_tickets').update({ admin_reply: reply, status: 'resolved' }).eq('id', id);
      if (error) throw error;
      setSupportReplies(prev => ({ ...prev, [id]: '' }));
      showToast('تم إرسال الرد وإغلاق التذكرة كتم حلها.', 'success');
      await load();
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذر إرسال رد الدعم.', 'error'); }
  };
  const handleAvailability = async () => {
    try { const next = await setCaptainAvailability(!captainOnline); setCaptainOnline(next); showToast(next ? 'أصبحت متاحاً لاستلام الطلبات.' : 'تم إيقاف استقبال الطلبات.', 'success'); }
    catch (e) { showToast(e instanceof Error ? e.message : 'تعذّر تغيير حالة التوفر.', 'error'); }
  };
  const handleTopupRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await createManualTopupRequest({ amount: Number(topupAmount), paymentMethod: 'bank_transfer', referenceNumber: topupRef, walletId: portalWallet?.id });
      showToast('تم إرسال طلب الشحن للمراجعة. لن يتغير الرصيد قبل اعتماد الإدارة.', 'success'); setTopupAmount(''); setTopupRef('');
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذّر إرسال طلب الشحن.', 'error'); }
  };
  const handleWithdrawalRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await createWithdrawalRequest({ amount: Number(withdrawAmount), payoutMethod: 'jawwal_pay', accountDetails: withdrawAccount, walletId: portalWallet?.id });
      showToast('تم إرسال طلب السحب للمراجعة. لم يتم تنفيذ صرف إلكتروني تلقائي.', 'success'); setWithdrawAmount(''); setWithdrawAccount('');
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذّر إرسال طلب السحب.', 'error'); }
  };
  useEffect(() => {
    if (!selectedRestaurant) { setRestaurantMenu([]); setRestaurantCart({}); return; }
    void getRestaurantMenu(selectedRestaurant).then(rows => setRestaurantMenu(rows as Row[])).catch(error => showToast(error instanceof Error ? error.message : 'تعذر تحميل قائمة المطعم.', 'error'));
    setRestaurantCart({});
  }, [selectedRestaurant, showToast]);
  const handleCreateRestaurantOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = Object.entries(restaurantCart).filter(([, quantity]) => quantity > 0).map(([product_id, quantity]) => ({ product_id, quantity }));
    try {
      const created = await createRestaurantOrder({ merchantId: selectedRestaurant, zoneId: orderZone, dropoffAddress: restaurantDropoff, distanceKm: Number(restaurantDistance), items, note: restaurantNote, paymentMethod: 'cash' });
      showToast(`وصل طلبك إلى المطعم ${created.order_code} وبانتظار قبوله.`, 'success');
      setRestaurantCart({}); setRestaurantNote(''); setRestaurantDropoff(''); await load();
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذر إرسال طلب المطعم.', 'error'); }
  };
  const handleMerchantAccept = async (orderId: string) => {
    try { const result = await acceptRestaurantOrder(orderId); showToast(result.offers_created ? `تم قبول الطلب وإرساله إلى ${result.offers_created} كابتن.` : 'تم قبول الطلب، ويجري البحث عن كابتن متاح.', 'success'); await load(); }
    catch (error) { showToast(error instanceof Error ? error.message : 'تعذر قبول طلب المطعم.', 'error'); }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    try { const created = await createCitizenOrder({ zoneId: orderZone, orderType: 'parcel', pickupAddress, dropoffAddress, distanceKm: Number(orderDistance), description: orderDescription, paymentMethod: 'cash' });
      showToast(`تم إنشاء الطلب ${created.order_code} بنجاح.`, 'success'); setPickupAddress(''); setDropoffAddress(''); setOrderDescription(''); await load();
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذّر إنشاء الطلب.', 'error'); }
  };
  const handleAdvanceCaptainOrder = async (orderId: string, nextStatus: 'picked_up' | 'on_the_way' | 'delivered') => {
    try {
      await advanceCaptainOrderStatus(orderId, nextStatus);
      showToast(nextStatus === 'picked_up' ? 'تم تأكيد استلام الشحنة.' : nextStatus === 'on_the_way' ? 'تم تحديث الطلب إلى: في الطريق.' : 'تم تأكيد تسليم الطلب للمستلم.', 'success');
      await load();
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذر تحديث حالة الطلب.', 'error'); }
  };
  const handleAcceptOffer = async (orderId: string) => {
    try { await acceptCaptainDispatchOffer(orderId); showToast('تم قبول الطلب وإسناده إليك.', 'success'); await load(); }
    catch (error) { showToast(error instanceof Error ? error.message : 'تعذّر قبول الطلب.', 'error'); }
  };
  const handleCancelOrder = async (orderId: string) => {
    try { await cancelCitizenOrder(orderId); showToast('تم إلغاء الطلب.', 'success'); await load(); }
    catch (error) { showToast(error instanceof Error ? error.message : 'تعذّر إلغاء الطلب.', 'error'); }
  };
  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault(); if (!merchant?.id) return;
    try { await saveMerchantProduct({ merchantId: merchant.id, name: productName, category: 'عام', price: Number(productPrice) }); setProductName(''); setProductPrice(''); showToast('تم حفظ المنتج في Supabase.', 'success'); await load(); }
    catch (error) { showToast(error instanceof Error ? error.message : 'تعذّر حفظ المنتج.', 'error'); }
  };

  if (!profile) return <div className="min-h-screen grid place-items-center bg-[#081122] text-[#E9D49A]" dir="rtl">جارٍ تجهيز حسابك الآمن…</div>;
  return <main dir="rtl" className="min-h-screen bg-[radial-gradient(ellipse_at_top,#1b3152_0%,#0b172b_42%,#070e1b_100%)] text-[#F7F4EC] pb-12">
    <header className="sticky top-0 z-20 border-b border-[#D9BC78]/20 bg-[#081426]/85 backdrop-blur-xl">
      <div className="mx-auto max-w-6xl px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3"><div className="h-11 w-11 rounded-2xl border border-[#D9BC78]/50 bg-gradient-to-br from-[#D8BE7B]/20 to-transparent grid place-items-center"><Icon className="w-5 h-5 text-[#E8D39A]" /></div><div><div className="text-[10px] tracking-[.22em] text-[#D9BC78]">MERSAL • SUPABASE CORE</div><h1 className="font-black text-base">{meta.title}</h1></div></div>
        <div className="flex items-center gap-2"><Link to="/notifications" className="min-h-11 min-w-11 grid place-items-center rounded-xl border border-white/10 hover:bg-white/5" aria-label="الإشعارات">🔔</Link><Link to="/support" className="hidden sm:grid min-h-11 min-w-11 place-items-center rounded-xl border border-white/10 hover:bg-white/5 text-xs" aria-label="الدعم">الدعم</Link><PWAInstallButton className="hidden sm:inline-flex" /><button onClick={() => void load()} disabled={busy} className="min-h-11 min-w-11 rounded-xl border border-white/10 p-2.5 hover:bg-white/5" aria-label="تحديث"><RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} /></button><button onClick={() => void logout()} className="min-h-11 rounded-xl border border-rose-300/20 px-3 py-2.5 text-xs text-rose-200 hover:bg-rose-400/10 flex items-center gap-2"><LogOut className="w-4 h-4" /> خروج</button></div>
      </div>
    </header>
    <div className="mx-auto max-w-6xl px-4 pt-7 space-y-6">
      <div className="sm:hidden flex justify-end"><PWAInstallButton className="w-full justify-center min-h-11" /></div>
      <section className="relative overflow-hidden rounded-[28px] border border-[#D9BC78]/25 bg-gradient-to-l from-[#1A3151]/90 via-[#142640]/90 to-[#101D32]/90 p-6 shadow-2xl shadow-black/20">
        <div className="absolute -left-12 -top-20 h-56 w-56 rounded-full border border-[#D9BC78]/10" /><div className="absolute -left-4 -top-12 h-40 w-40 rounded-full border border-[#D9BC78]/10" />
        <div className="relative"><div className="text-xs text-[#DCC58C] mb-2">مرحباً بعودتك</div><h2 className="text-2xl md:text-3xl font-black">{profile.fullName}</h2><p className="text-sm text-slate-300 mt-2">{meta.subtitle}</p><div className="flex flex-wrap gap-2 mt-4"><span className="rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1 text-[11px] text-emerald-200">جلسة Supabase موثّقة</span><span className="rounded-full border border-[#D9BC78]/20 bg-[#D9BC78]/10 px-3 py-1 text-[11px] text-[#E8D39A]">{profile.phone}</span><span className="rounded-full border border-white/10 px-3 py-1 text-[11px] text-slate-300">{profile.status === 'active' ? 'حساب نشط' : profile.status}</span></div></div>
      </section>
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[#D9BC78]/20 bg-white/[.045] p-4"><div className="flex items-center justify-between text-slate-300 text-xs"><span>رصيد المحفظة</span><Wallet className="w-4 h-4 text-[#E5CD91]" /></div><div className="text-2xl font-black text-[#F0DDA9] mt-3">{money(portalWallet?.balance)}</div><div className="text-[10px] text-slate-400 mt-1">شيكل إسرائيلي • من قاعدة البيانات</div></div>
        <div className="rounded-2xl border border-white/10 bg-white/[.045] p-4"><div className="text-xs text-slate-300">إجمالي الطلبات</div><div className="text-2xl font-black mt-3">{portal === 'admin' ? metrics.orders : orders.length}</div><div className="text-[10px] text-slate-400 mt-1">السجلات المسموح بها وفق RLS</div></div>
        <div className="rounded-2xl border border-white/10 bg-white/[.045] p-4"><div className="text-xs text-slate-300">طلبات قيد التنفيذ</div><div className="text-2xl font-black mt-3">{portal === 'admin' ? metrics.pendingCaptains + metrics.pendingMerchants : pendingOrders}</div><div className="text-[10px] text-slate-400 mt-1">تحديث مباشر عند توفر السجلات</div></div>
        <div className="rounded-2xl border border-white/10 bg-white/[.045] p-4"><div className="text-xs text-slate-300">إجمالي المودع</div><div className="text-2xl font-black mt-3">{money(portalWallet?.totalCredited)}</div><div className="text-[10px] text-slate-400 mt-1">إجمالي الحركات الدائنة</div></div>
      </section>
      {portal === 'admin' && <section className="grid sm:grid-cols-3 gap-3"><div className="rounded-2xl bg-white/[.045] border border-white/10 p-4"><div className="text-xs text-slate-300">المستخدمون</div><b className="text-2xl block mt-2">{metrics.users}</b></div><div className="rounded-2xl bg-white/[.045] border border-white/10 p-4"><div className="text-xs text-slate-300">طلبات كباتن بانتظار المراجعة</div><b className="text-2xl block mt-2">{metrics.pendingCaptains}</b></div><div className="rounded-2xl bg-white/[.045] border border-white/10 p-4"><div className="text-xs text-slate-300">طلبات تجار بانتظار المراجعة</div><b className="text-2xl block mt-2">{metrics.pendingMerchants}</b></div></section>}
      {portal === 'admin' && <section className="grid lg:grid-cols-2 gap-3"><div className="rounded-2xl border border-white/10 bg-white/[.045] p-5"><h3 className="font-black">طلبات اعتماد الكباتن</h3>{captainApps.length ? captainApps.map(a => <div key={a.id} className="mt-3 rounded-xl border border-white/10 p-3"><div className="font-bold text-sm">{a.full_name}</div><div className="text-[11px] text-slate-400 mt-1">{a.phone} · {a.vehicle_type} · {a.plate_number || 'دون لوحة'}</div><div className="flex gap-2 mt-3"><button onClick={() => void reviewApplication('captain_applications',a.id,'approved')} className="rounded-lg bg-emerald-400/15 text-emerald-200 px-3 py-2 text-[11px]">اعتماد</button><button onClick={() => void reviewApplication('captain_applications',a.id,'rejected')} className="rounded-lg bg-rose-400/10 text-rose-200 px-3 py-2 text-[11px]">رفض</button></div></div>) : <p className="text-xs text-slate-400 mt-3">لا توجد طلبات معلقة.</p>}</div><div className="rounded-2xl border border-white/10 bg-white/[.045] p-5"><h3 className="font-black">طلبات اعتماد التجار</h3>{merchantApps.length ? merchantApps.map(a => <div key={a.id} className="mt-3 rounded-xl border border-white/10 p-3"><div className="font-bold text-sm">{a.business_name}</div><div className="text-[11px] text-slate-400 mt-1">{a.phone} · {a.business_type} · {a.address}</div><div className="flex gap-2 mt-3"><button onClick={() => void reviewApplication('merchant_applications',a.id,'approved')} className="rounded-lg bg-emerald-400/15 text-emerald-200 px-3 py-2 text-[11px]">اعتماد</button><button onClick={() => void reviewApplication('merchant_applications',a.id,'rejected')} className="rounded-lg bg-rose-400/10 text-rose-200 px-3 py-2 text-[11px]">رفض</button></div></div>) : <p className="text-xs text-slate-400 mt-3">لا توجد طلبات معلقة.</p>}</div></section>}
      {portal !== 'admin' && <section className="grid lg:grid-cols-2 gap-3"><div className="rounded-2xl border border-[#D9BC78]/20 bg-white/[.045] p-5"><h3 className="font-black">شحن المحفظة</h3><p className="text-xs text-slate-400 mt-1">طلب شحن يدوي مع رقم مرجعي؛ الرصيد لا يتغير إلا بعد اعتماد مالي موثق.</p><form onSubmit={handleTopupRequest} className="grid grid-cols-[1fr_1fr_auto] gap-2 mt-4"><input type="number" min="1" step="0.01" required value={topupAmount} onChange={e=>setTopupAmount(e.target.value)} placeholder="المبلغ ₪" className="min-w-0 rounded-xl bg-[#071326] border border-white/10 px-3 py-3 text-xs"/><input required value={topupRef} onChange={e=>setTopupRef(e.target.value)} placeholder="رقم الإيصال" className="min-w-0 rounded-xl bg-[#071326] border border-white/10 px-3 py-3 text-xs"/><button className="rounded-xl bg-[#D9BC78]/15 border border-[#D9BC78]/30 text-[#E8D39A] px-3 text-xs font-bold">إرسال</button></form></div>{(portal === 'captain' || portal === 'merchant') && <div className="rounded-2xl border border-[#D9BC78]/20 bg-white/[.045] p-5"><h3 className="font-black">طلب سحب الأرباح</h3><p className="text-xs text-slate-400 mt-1">طلب السحب يخضع لمراجعة الإدارة؛ الصرف التلقائي غير مفعّل حتى اعتماد واجهة Payout رسمياً.</p><form onSubmit={handleWithdrawalRequest} className="grid grid-cols-2 gap-2 mt-4"><input type="number" min="1" step="0.01" required value={withdrawAmount} onChange={e=>setWithdrawAmount(e.target.value)} placeholder="المبلغ ₪" className="rounded-xl bg-[#071326] border border-white/10 px-3 py-3 text-xs"/><input required value={withdrawAccount} onChange={e=>setWithdrawAccount(e.target.value)} placeholder="رقم جوال المحفظة" className="rounded-xl bg-[#071326] border border-white/10 px-3 py-3 text-xs"/><button className="col-span-2 rounded-xl bg-[#D9BC78]/15 border border-[#D9BC78]/30 text-[#E8D39A] px-3 py-3 text-xs font-bold">إرسال طلب السحب</button></form></div>}</section>}
      {portal === 'admin' && <section className="rounded-2xl border border-[#D9BC78]/20 bg-white/[.045] p-5"><h3 className="font-black">مركز تذاكر الدعم</h3><p className="mt-1 text-xs text-slate-400">التذاكر المفتوحة التي تحتاج متابعة من فريق الإدارة.</p>{supportTickets.length ? supportTickets.map(t => <div key={t.id} className="mt-3 rounded-xl border border-white/10 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{t.subject}</b><span className="text-[10px] text-[#E8D39A]">{t.category} · {t.status}</span></div><p className="mt-2 text-xs leading-6 text-slate-300">{t.message}</p><textarea value={supportReplies[t.id] || ''} onChange={e=>setSupportReplies(prev=>({...prev,[t.id]:e.target.value}))} rows={2} placeholder="اكتب رد الإدارة..." className="mt-3 w-full rounded-xl border border-white/10 bg-[#071326] p-3 text-xs"/><button onClick={() => void replyToSupportTicket(t.id)} className="mt-2 rounded-lg bg-emerald-400/15 px-3 py-2 text-[11px] text-emerald-200">إرسال الرد وإغلاق التذكرة</button></div>) : <p className="mt-3 text-xs text-slate-400">لا توجد تذاكر مفتوحة.</p>}</section>}
      {portal === 'admin' && <section className="grid lg:grid-cols-2 gap-3"><div className="rounded-2xl border border-white/10 bg-white/[.045] p-5"><h3 className="font-black">طلبات شحن بانتظار الاعتماد</h3>{topupRequests.length ? topupRequests.map(r => <div key={r.id} className="mt-3 rounded-xl border border-white/10 p-3"><div className="flex justify-between gap-2"><b className="text-sm">{money(r.amount)}</b><span className="text-[10px] text-slate-400">{r.payment_method}</span></div><p className="text-[11px] text-slate-400 mt-1">مرجع: {r.reference_number}</p><div className="flex gap-2 mt-3"><button onClick={() => void reviewFinancialRequest('topup_requests',r.id,'approved')} className="rounded-lg bg-emerald-400/15 text-emerald-200 px-3 py-2 text-[11px]">اعتماد وإضافة الرصيد</button><button onClick={() => void reviewFinancialRequest('topup_requests',r.id,'rejected')} className="rounded-lg bg-rose-400/10 text-rose-200 px-3 py-2 text-[11px]">رفض</button></div></div>) : <p className="text-xs text-slate-400 mt-3">لا توجد طلبات شحن معلقة.</p>}</div><div className="rounded-2xl border border-white/10 bg-white/[.045] p-5"><div className="flex items-center justify-between gap-2"><h3 className="font-black">طلبات السحب الإلكتروني</h3><Link to="/admin/payout-settings" className="rounded-lg border border-[#D9BC78]/30 px-3 py-2 text-[11px] text-[#E8D39A]">إعداد Payout</Link></div><p className="text-[10px] text-slate-500 mt-1">يُحجز الرصيد عند الطلب. الصرف يرسل للمزوّد بعد ضبط بياناته، ولا يُسجل مدفوعاً إلا بتأكيد نجاح صريح.</p>{withdrawalRequests.length ? withdrawalRequests.map(r => <div key={r.id} className="mt-3 rounded-xl border border-white/10 p-3"><div className="flex justify-between gap-2"><b className="text-sm">{money(r.amount)}</b><span className="text-[10px] text-slate-400">{r.payout_method} · {r.payout_state || 'not_configured'}</span></div><p className="text-[11px] text-slate-400 mt-1">بيانات المستفيد: {r.account_details}</p>{r.provider_reference && <p className="mt-1 text-[10px] text-slate-500">مرجع المزوّد: {r.provider_reference}</p>}{r.payout_message && <p className="mt-1 text-[10px] text-slate-400">{r.payout_message}</p>}<div className="mt-3 flex flex-wrap gap-2"><button onClick={() => void dispatchPayout(r.id)} disabled={!['not_configured','queued'].includes(r.payout_state || 'not_configured')} className="rounded-lg bg-emerald-400/15 px-3 py-2 text-[11px] text-emerald-200 disabled:opacity-40">إرسال للمزوّد</button>{['not_configured','queued','failed'].includes(r.payout_state || 'not_configured') ? <button onClick={() => void reviewFinancialRequest('withdrawal_requests',r.id,'rejected')} className="rounded-lg bg-rose-400/10 px-3 py-2 text-[11px] text-rose-200">رفض وإرجاع الرصيد</button> : <button onClick={() => void reviewFinancialRequest('withdrawal_requests',r.id,'rejected')} className="rounded-lg bg-rose-400/10 px-3 py-2 text-[11px] text-rose-200">تأكيد عدم الصرف ثم الرفض وإرجاع الرصيد</button>}</div></div>) : <p className="text-xs text-slate-400 mt-3">لا توجد طلبات سحب معلقة.</p>}</div></section>}
      {portal === 'customer' && <section className="rounded-2xl border border-[#D9BC78]/20 bg-white/[.045] p-5"><div className="mb-4"><h3 className="font-black">اطلب من مطعم</h3><p className="text-xs text-slate-400 mt-1">يرسل الطلب للمطعم أولاً. بعد قبول المطعم فقط، يُعرض على الكباتن المتاحين.</p></div><form onSubmit={handleCreateRestaurantOrder} className="grid sm:grid-cols-2 gap-3"><label className="text-xs text-slate-300">المطعم<select required value={selectedRestaurant} onChange={e=>setSelectedRestaurant(e.target.value)} className="mt-1 w-full rounded-xl bg-[#071326] border border-white/10 px-3 py-3 text-sm"><option value="">اختر المطعم</option>{restaurants.map(r=><option key={r.id} value={r.id}>{r.name} — {r.address}</option>)}</select></label><label className="text-xs text-slate-300">منطقة التوصيل<select value={orderZone} onChange={e=>setOrderZone(e.target.value)} className="mt-1 w-full rounded-xl bg-[#071326] border border-white/10 px-3 py-3 text-sm">{zones.filter(z=>z.isActive).map(z=><option key={z.id} value={z.id}>{z.nameAr}</option>)}</select></label><label className="text-xs text-slate-300">عنوان التسليم<input required value={restaurantDropoff} onChange={e=>setRestaurantDropoff(e.target.value)} placeholder="عنوانك بالتفصيل" className="mt-1 w-full rounded-xl bg-[#071326] border border-white/10 px-3 py-3 text-sm"/></label><label className="text-xs text-slate-300">المسافة بالكيلومتر<input required type="number" min="0.1" max="100" step="0.1" value={restaurantDistance} onChange={e=>setRestaurantDistance(e.target.value)} className="mt-1 w-full rounded-xl bg-[#071326] border border-white/10 px-3 py-3 text-sm"/></label><div className="sm:col-span-2 rounded-xl border border-white/10 p-3"><h4 className="text-sm font-bold mb-2">قائمة المطعم</h4>{restaurantMenu.length ? restaurantMenu.map(item=><div key={item.id} className="flex items-center justify-between gap-3 py-2 border-b border-white/5 last:border-0"><div className="min-w-0"><div className="text-sm font-semibold">{item.name}</div><div className="text-xs text-[#E8D39A]">{money(item.price)}</div></div><div className="flex items-center gap-2"><button type="button" aria-label={`تقليل ${item.name}`} onClick={()=>setRestaurantCart(c=>({...c,[item.id]:Math.max(0,(c[item.id]||0)-1)}))} className="min-w-10 min-h-10 rounded-lg border border-white/10">−</button><span className="w-5 text-center text-sm">{restaurantCart[item.id]||0}</span><button type="button" aria-label={`زيادة ${item.name}`} onClick={()=>setRestaurantCart(c=>({...c,[item.id]:Math.min(99,(c[item.id]||0)+1)}))} className="min-w-10 min-h-10 rounded-lg border border-[#D9BC78]/30 text-[#E8D39A]">+</button></div></div>) : <p className="text-xs text-slate-400">{selectedRestaurant ? 'لا توجد منتجات متاحة حالياً في هذا المطعم.' : 'اختر مطعماً لعرض المنتجات.'}</p>}</div><label className="sm:col-span-2 text-xs text-slate-300">ملاحظات للمطعم (اختياري)<input value={restaurantNote} onChange={e=>setRestaurantNote(e.target.value)} placeholder="مثلاً: بدون بصل" className="mt-1 w-full rounded-xl bg-[#071326] border border-white/10 px-3 py-3 text-sm"/></label><button disabled={!selectedRestaurant || !Object.values(restaurantCart).some(q=>q>0)} className="sm:col-span-2 disabled:opacity-40 rounded-xl bg-gradient-to-l from-[#E6D19B] to-[#B9954D] text-[#101A2A] px-4 py-3 text-sm font-black">إرسال الطلب للمطعم — الدفع نقداً</button></form></section>}
      {portal === 'captain' && <section className="rounded-2xl border border-[#D9BC78]/20 bg-white/[.045] p-5"><h3 className="font-black">عروض التوصيل المتاحة</h3><p className="text-xs text-slate-400 mt-1">العروض الموجهة لحسابك فقط، وقبول العرض يتم عبر RPC ذري في Supabase.</p>{offers.length ? offers.map(o => <div key={o.id} className="mt-3 rounded-xl border border-white/10 p-3 flex items-center justify-between gap-3"><div><b className="text-sm">{o.orders?.order_code || `طلب ${String(o.order_id).slice(0,8)}`}</b><p className="text-[11px] text-slate-400 mt-1">{o.orders?.pickup_address || 'عنوان الاستلام'} ← {o.orders?.dropoff_address || 'عنوان التسليم'}</p></div><button onClick={() => void handleAcceptOffer(o.order_id)} className="rounded-lg bg-emerald-400/15 text-emerald-200 border border-emerald-300/20 px-3 py-2 text-xs font-bold">قبول الطلب</button></div>) : <p className="text-xs text-slate-400 mt-4">لا توجد عروض نشطة حالياً.</p>}</section>}
      {portal === 'captain' && <section className="rounded-2xl border border-[#D9BC78]/20 bg-white/[.045] p-5 flex items-center justify-between gap-4"><div><h3 className="font-bold">حالة استقبال الطلبات</h3><p className="text-xs text-slate-400 mt-1">لا يمكن التفعيل إلا للكابتن المعتمد من الإدارة.</p></div><button onClick={() => void handleAvailability()} className={`rounded-xl px-4 py-3 text-xs font-bold flex items-center gap-2 ${captainOnline ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-300/20' : 'bg-[#D9BC78]/15 text-[#E8D39A] border border-[#D9BC78]/30'}`}><Power className="w-4 h-4" />{captainOnline ? 'متاح الآن' : 'غير متاح'}</button></section>}
      {portal === 'merchant' && <section className="rounded-2xl border border-[#D9BC78]/20 bg-white/[.045] p-5"><div className="flex items-center justify-between gap-3"><div><h3 className="font-bold">إدارة المنتجات</h3><p className="text-xs text-slate-400 mt-1">{merchant?.name || 'بانتظار اعتماد بيانات المتجر'}</p></div><span className="text-xs text-[#E8D39A]">{products.length} منتج</span></div>{merchant && <form onSubmit={handleAddProduct} className="grid sm:grid-cols-[1fr_150px_auto] gap-2 mt-4"><input value={productName} onChange={e => setProductName(e.target.value)} required placeholder="اسم المنتج" className="rounded-xl bg-[#071326] border border-white/10 px-3 py-3 text-sm outline-none focus:border-[#D9BC78]/50"/><input value={productPrice} onChange={e => setProductPrice(e.target.value)} required type="number" min="0" step="0.01" placeholder="السعر ₪" className="rounded-xl bg-[#071326] border border-white/10 px-3 py-3 text-sm outline-none focus:border-[#D9BC78]/50"/><button className="rounded-xl bg-gradient-to-l from-[#E6D19B] to-[#B9954D] text-[#101A2A] px-4 py-3 text-xs font-black flex items-center justify-center gap-2"><Plus className="w-4 h-4"/>إضافة المنتج</button></form>}{products.slice(0,8).map(p => <div key={p.id} className="mt-3 flex justify-between border-t border-white/5 pt-3 text-sm"><span>{p.name}</span><b className="text-[#E8D39A]">{money(p.price)}</b></div>)}</section>}
      {portal === 'admin' && <section className="rounded-2xl border border-[#D9BC78]/20 bg-white/[.045] p-5"><h3 className="font-black">سجل التدقيق الإداري والمالي</h3><p className="text-[11px] text-slate-400 mt-1">آخر 30 عملية مسجلة تلقائياً من قاعدة البيانات.</p>{auditLogs.length ? auditLogs.map(a=><div key={a.id} className="border-t border-white/5 py-3 text-xs"><div className="flex flex-wrap justify-between gap-2"><b>{a.action}</b><span className="text-slate-500">{new Date(a.created_at).toLocaleString('ar')}</span></div><div className="text-slate-400 mt-1">{a.target_type} · {a.target_id}</div><p className="text-slate-500 mt-1 break-words">{a.details}</p></div>) : <p className="text-xs text-slate-400 mt-3">لا توجد أحداث تدقيق حتى الآن.</p>}</section>}
      <section className="rounded-2xl border border-white/10 bg-white/[.045] overflow-hidden"><div className="flex items-center justify-between p-5 border-b border-white/10"><div><h3 className="font-black">{portal === 'admin' ? 'مؤشرات التشغيل' : 'الطلبات الأخيرة'}</h3><p className="text-[11px] text-slate-400 mt-1">بيانات مباشرة من Supabase</p></div><Activity className="w-5 h-5 text-[#D9BC78]"/></div>{orders.length ? <div className="divide-y divide-white/5">{orders.slice(0,12).map(o => <div key={o.id} className="p-4 flex flex-wrap items-center justify-between gap-3"><div><div className="text-sm font-bold">{o.order_code || `طلب ${String(o.id).slice(0,8)}`}</div><div className="text-[11px] text-slate-400 mt-1">{o.description || o.dropoff_address || 'طلب توصيل'} • {new Date(o.created_at).toLocaleString('ar')}</div>{o.order_items?.length > 0 && <div className="mt-2 text-[11px] text-slate-300">{o.order_items.map((it: Row) => `${it.product_name} × ${it.quantity}`).join('، ')}</div>}</div><div className="text-left"><div className="text-sm font-black text-[#E8D39A]">{money(o.total_price)}</div><div className="text-[10px] text-slate-400 mt-1">{statusName[o.status] || o.status}</div>{portal === 'merchant' && o.status === 'awaiting_merchant' && <button onClick={() => void handleMerchantAccept(o.id)} className="mt-2 rounded-lg bg-emerald-400/15 px-3 py-2 text-[10px] text-emerald-200">قبول الطلب وإرساله للكباتن</button>}{portal === 'customer' && ['pending','awaiting_merchant','searching_captain','offered'].includes(o.status) && <button onClick={() => void handleCancelOrder(o.id)} className="mt-2 text-[10px] text-rose-200 underline">إلغاء الطلب</button>}{portal === 'captain' && o.status === 'accepted' && <button onClick={() => void handleAdvanceCaptainOrder(o.id,'picked_up')} className="mt-2 rounded-lg bg-[#D9BC78]/15 px-3 py-2 text-[10px] text-[#E8D39A]">تأكيد استلام الشحنة</button>}{portal === 'captain' && o.status === 'picked_up' && <button onClick={() => void handleAdvanceCaptainOrder(o.id,'on_the_way')} className="mt-2 rounded-lg bg-[#D9BC78]/15 px-3 py-2 text-[10px] text-[#E8D39A]">بدء التوصيل</button>}{portal === 'captain' && o.status === 'on_the_way' && <button onClick={() => void handleAdvanceCaptainOrder(o.id,'delivered')} className="mt-2 rounded-lg bg-emerald-400/15 px-3 py-2 text-[10px] text-emerald-200">تأكيد التسليم</button>}</div></div>)}</div> : <div className="p-8 text-center"><Clock3 className="w-8 h-8 text-slate-500 mx-auto mb-2"/><p className="text-sm text-slate-300">لا توجد طلبات ظاهرة لهذا الحساب حالياً.</p><p className="text-[10px] text-slate-500 mt-1">لن نعرض بيانات تجريبية أو طلبات لا تسمح بها صلاحياتك.</p></div>}</section>
      <section className="rounded-2xl border border-white/10 bg-white/[.045] overflow-hidden"><div className="p-5 border-b border-white/10"><h3 className="font-black">آخر حركات المحفظة</h3><p className="text-[11px] text-slate-400 mt-1">قيود فعلية محفوظة في سجل الحركات</p></div>{activity.length ? activity.map(t => <div key={t.id} className="p-4 border-b border-white/5 flex justify-between gap-3 text-xs"><div><div className="font-bold">{t.description || t.type}</div><div className="text-slate-500 mt-1">{new Date(t.created_at).toLocaleString('ar')}</div></div><b className="text-[#E8D39A]">{money(t.amount)}</b></div>) : <p className="p-6 text-center text-xs text-slate-400">لا توجد حركات مالية بعد.</p>}</section>
      <div className="text-center text-[10px] text-slate-500">MERSAL LOGISTICS · ROYAL NAVY & CHAMPAGNE GOLD · Supabase secured core</div>
    </div>
  </main>;
};
