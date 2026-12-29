import React, { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bell, CheckCheck, Headset, RefreshCw, Send } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

type Notice = { id: string; title: string; body: string; category: string; is_read: boolean; link: string | null; created_at: string };
type Ticket = { id: string; subject: string; message: string; category: string; order_code: string | null; status: string; admin_reply: string | null; created_at: string };
const ticketStatus: Record<string, string> = { open: 'مفتوحة', in_progress: 'قيد المعالجة', resolved: 'تم الحل', closed: 'مغلقة' };

export const PortalNotificationsPage: React.FC = () => {
  const { user, profile } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<Notice[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.from('user_notifications').select('id,title,body,category,is_read,link,created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      setItems((data || []) as Notice[]);
    } catch (e) { showToast(e instanceof Error ? e.message : 'تعذر تحميل الإشعارات.', 'error'); }
    finally { setBusy(false); }
  }, [user?.id, showToast]);

  useEffect(() => {
    void load();
    if (!user) return;
    const channel = supabase.channel(`notifications-page-${user.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'user_notifications', filter: `user_id=eq.${user.id}` }, () => void load()).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user?.id, load]);

  const markRead = async (id?: string) => {
    if (!user) return;
    const unread = items.filter(x => !x.is_read && (!id || x.id === id)).map(x => x.id);
    if (!unread.length) return;
    const { error } = await supabase.from('user_notifications').update({ is_read: true }).in('id', unread).eq('user_id', user.id);
    if (error) showToast(error.message, 'error'); else { setItems(prev => prev.map(x => unread.includes(x.id) ? { ...x, is_read: true } : x)); showToast('تم تحديث حالة الإشعارات.', 'success'); }
  };

  return <main dir="rtl" className="min-h-screen bg-[#081426] text-[#F7F4EC] px-4 py-6">
    <div className="mx-auto max-w-3xl">
      <Link to={profile?.role === 'captain' ? '/captain/dashboard' : profile?.role === 'merchant' ? '/merchant/dashboard' : profile?.role === 'admin' ? '/admin/dashboard' : '/customer/dashboard'} className="inline-flex min-h-11 items-center gap-2 text-sm text-[#E8D39A]"><ArrowRight className="h-4 w-4"/> العودة للبوابة</Link>
      <header className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><div className="grid h-12 w-12 place-items-center rounded-2xl border border-[#D9BC78]/30 bg-[#D9BC78]/10"><Bell className="h-5 w-5 text-[#E8D39A]"/></div><div><h1 className="text-2xl font-black">مركز الإشعارات</h1><p className="mt-1 text-xs text-slate-400">تنبيهات حسابك وطلباتك ومحفظتك من قاعدة البيانات</p></div></div>
        <div className="flex gap-2"><button onClick={() => void markRead()} className="min-h-11 rounded-xl border border-[#D9BC78]/30 px-3 text-xs text-[#E8D39A]"><CheckCheck className="ml-1 inline h-4 w-4"/> قراءة الكل</button><button onClick={() => void load()} disabled={busy} className="min-h-11 rounded-xl border border-white/10 p-3" aria-label="تحديث"><RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`}/></button></div>
      </header>
      <section className="mt-6 space-y-3">
        {items.length ? items.map(item => <article key={item.id} className={`rounded-2xl border p-4 ${item.is_read ? 'border-white/10 bg-white/[.035]' : 'border-[#D9BC78]/35 bg-[#D9BC78]/[.07]'}`}>
          <div className="flex items-start justify-between gap-3"><div><div className="flex items-center gap-2"><h2 className="font-bold">{item.title}</h2>{!item.is_read && <span className="rounded-full bg-[#D9BC78]/20 px-2 py-1 text-[10px] text-[#E8D39A]">جديد</span>}</div><p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-slate-300">{item.body}</p><p className="mt-3 text-[10px] text-slate-500">{item.category} · {new Date(item.created_at).toLocaleString('ar')}</p></div>{!item.is_read && <button onClick={() => void markRead(item.id)} className="min-h-11 shrink-0 rounded-lg border border-white/10 px-3 text-[11px]">قراءة</button>}</div>
        </article>) : <div className="rounded-2xl border border-white/10 p-10 text-center text-sm text-slate-400">لا توجد إشعارات حالياً.</div>}
      </section>
    </div>
  </main>;
};

export const PortalSupportPage: React.FC = () => {
  const { user, profile } = useAuth();
  const { showToast } = useToast();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('general');
  const [orderCode, setOrderCode] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase.from('support_tickets').select('id,subject,message,category,order_code,status,admin_reply,created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(50);
    if (error) showToast(error.message, 'error'); else setTickets((data || []) as Ticket[]);
  }, [user?.id, showToast]);

  useEffect(() => {
    void load();
    if (!user) return;
    const channel = supabase.channel(`support-tickets-${user.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'support_tickets', filter: `user_id=eq.${user.id}` }, () => void load()).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user?.id, load]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !subject.trim() || !message.trim()) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('support_tickets').insert({ user_id: user.id, subject: subject.trim(), message: message.trim(), category, order_code: orderCode.trim() || null, status: 'open' });
      if (error) throw error;
      setSubject(''); setMessage(''); setOrderCode('');
      showToast('تم إرسال تذكرة الدعم بنجاح.', 'success');
      await load();
    } catch (e) { showToast(e instanceof Error ? e.message : 'تعذر إرسال التذكرة.', 'error'); }
    finally { setBusy(false); }
  };

  return <main dir="rtl" className="min-h-screen bg-[#081426] text-[#F7F4EC] px-4 py-6">
    <div className="mx-auto max-w-3xl">
      <Link to={profile?.role === 'captain' ? '/captain/dashboard' : profile?.role === 'merchant' ? '/merchant/dashboard' : profile?.role === 'admin' ? '/admin/dashboard' : '/customer/dashboard'} className="inline-flex min-h-11 items-center gap-2 text-sm text-[#E8D39A]"><ArrowRight className="h-4 w-4"/> العودة للبوابة</Link>
      <header className="mt-5 flex items-center gap-3"><div className="grid h-12 w-12 place-items-center rounded-2xl border border-[#D9BC78]/30 bg-[#D9BC78]/10"><Headset className="h-5 w-5 text-[#E8D39A]"/></div><div><h1 className="text-2xl font-black">مركز المساعدة والدعم</h1><p className="mt-1 text-xs text-slate-400">افتح تذكرة وتابع رد فريق مِرسال من حسابك</p></div></header>
      <form onSubmit={submit} className="mt-6 space-y-3 rounded-2xl border border-[#D9BC78]/20 bg-white/[.045] p-5">
        <label className="block text-xs text-slate-300">عنوان المشكلة<input required maxLength={120} value={subject} onChange={e=>setSubject(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm" placeholder="مثال: استفسار حول طلب توصيل"/></label>
        <label className="block text-xs text-slate-300">نوع الطلب<select value={category} onChange={e=>setCategory(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"><option value="general">استفسار عام</option><option value="order">مشكلة في طلب</option><option value="wallet">المحفظة والمدفوعات</option><option value="account">الحساب والتسجيل</option><option value="technical">مشكلة تقنية</option></select></label>
        <label className="block text-xs text-slate-300">رقم الطلب (اختياري)<input value={orderCode} onChange={e=>setOrderCode(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm" placeholder="MRS-..."/></label>
        <label className="block text-xs text-slate-300">تفاصيل الرسالة<textarea required maxLength={4000} rows={4} value={message} onChange={e=>setMessage(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-[#071326] p-3 text-sm" placeholder="اشرح لنا المشكلة أو الاستفسار..."/></label>
        <button disabled={busy} className="min-h-11 w-full rounded-xl bg-gradient-to-l from-[#E6D19B] to-[#B9954D] px-4 py-3 text-sm font-black text-[#101A2A]"><Send className="ml-2 inline h-4 w-4"/>{busy ? 'جارٍ الإرسال...' : 'إرسال تذكرة الدعم'}</button>
      </form>
      <section className="mt-6 space-y-3"><h2 className="font-black">تذاكر الدعم السابقة</h2>{tickets.length ? tickets.map(t => <article key={t.id} className="rounded-2xl border border-white/10 bg-white/[.035] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><b>{t.subject}</b><span className="rounded-full border border-[#D9BC78]/25 px-2 py-1 text-[10px] text-[#E8D39A]">{ticketStatus[t.status] || t.status}</span></div><p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-slate-300">{t.message}</p>{t.admin_reply && <div className="mt-3 rounded-xl border border-emerald-300/15 bg-emerald-300/[.06] p-3"><b className="text-xs text-emerald-200">رد الإدارة</b><p className="mt-1 text-sm text-slate-200">{t.admin_reply}</p></div>}<p className="mt-3 text-[10px] text-slate-500">{new Date(t.created_at).toLocaleString('ar')} · {t.order_code || 'بدون رقم طلب'}</p></article>) : <p className="rounded-xl border border-white/10 p-6 text-center text-xs text-slate-400">لا توجد تذاكر دعم حتى الآن.</p>}</section>
    </div>
  </main>;
};
