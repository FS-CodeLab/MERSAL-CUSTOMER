import React, { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowRight, Save, ShieldCheck, WalletCards } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const defaultTemplate = `{
  "amount": "\u0024{amount}",
  "mobile": "\u0024{mobile}",
  "external_reference": "\u0024{reference}",
  "currency": "ILS",
  "description": "\u0024{description}"
}`;

export const AdminPayoutSettingsPage: React.FC = () => {
  const { user, authReady, isAdmin } = useAuth();
  const { showToast } = useToast();
  const [providerName, setProviderName] = useState('LeadersMS');
  const [baseUrl, setBaseUrl] = useState('https://api.leadersms.ps');
  const [payoutPath, setPayoutPath] = useState('');
  const [statusPath, setStatusPath] = useState('');
  const [authMode, setAuthMode] = useState('hmac_sha256');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [privateKey, setPrivateKey] = useState('');
  const [token, setToken] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [authHeaderName, setAuthHeaderName] = useState('X-API-Key');
  const [signatureHeaderName, setSignatureHeaderName] = useState('X-Signature');
  const [timestampHeaderName, setTimestampHeaderName] = useState('X-Timestamp');
  const [statusField, setStatusField] = useState('status');
  const [referenceField, setReferenceField] = useState('reference');
  const [successValues, setSuccessValues] = useState('paid,success,completed,succeeded');
  const [template, setTemplate] = useState(defaultTemplate);
  const [enabled, setEnabled] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [savedAt, setSavedAt] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user || !isAdmin) return;
    void supabase.functions.invoke('payout-gateway', { body: { action: 'config_status' } }).then(({ data, error }) => {
      if (error) { showToast('تعذر قراءة إعدادات بوابة الصرف: ' + error.message, 'error'); return; }
      const c = data?.config;
      if (!c) return;
      setConfigured(true); setProviderName(c.provider_name || 'custom'); setBaseUrl(c.base_url || ''); setPayoutPath(c.payout_path || ''); setStatusPath(c.status_path || ''); setAuthMode(c.auth_mode || 'none'); setAuthHeaderName(c.auth_header_name || 'X-API-Key'); setSignatureHeaderName(c.signature_header_name || 'X-Signature'); setTimestampHeaderName(c.timestamp_header_name || 'X-Timestamp'); setStatusField(c.response_status_path || 'status'); setReferenceField(c.response_reference_path || 'reference'); setSuccessValues((c.success_values || []).join(',')); setTemplate(JSON.stringify(c.payload_template || {}, null, 2)); setEnabled(!!c.is_enabled); setSavedAt(c.updated_at || '');
    });
  }, [user?.id, isAdmin, showToast]);

  if (!authReady) return <div className="min-h-screen bg-[#081426] text-white grid place-items-center" dir="rtl">جارٍ التحقق من الصلاحيات...</div>;
  if (!user) return <Navigate to="/admin/login" replace />;
  if (!isAdmin) return <Navigate to="/" replace />;

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      let payloadTemplate: unknown;
      try { payloadTemplate = JSON.parse(template); } catch { throw new Error('قالب JSON غير صالح. راجع الأقواس والفواصل.'); }
      const credentials = { username, password, privateKey, token, apiKey };
      const { data, error } = await supabase.functions.invoke('payout-gateway', { body: { action: 'save_config', config: { provider_name: providerName, base_url: baseUrl, payout_path: payoutPath, status_path: statusPath || null, auth_mode: authMode, auth_header_name: authHeaderName, signature_header_name: signatureHeaderName, timestamp_header_name: timestampHeaderName, response_status_path: statusField, response_reference_path: referenceField, success_values: successValues.split(',').map(x=>x.trim()).filter(Boolean), payload_template: payloadTemplate, credentials, is_enabled: enabled } } });
      if (error) throw error; if (data?.error) throw new Error(data.error);
      setConfigured(true); setSavedAt(new Date().toISOString()); setUsername(''); setPassword(''); setPrivateKey(''); setToken(''); setApiKey('');
      showToast('تم حفظ إعدادات مزوّد السحب مشفّرة داخل الخادم.', 'success');
    } catch (err) { showToast(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.', 'error'); }
    finally { setBusy(false); }
  };

  return <main dir="rtl" className="min-h-screen bg-[#081426] px-4 py-6 text-[#F7F4EC]"><div className="mx-auto max-w-3xl">
    <Link to="/admin/dashboard" className="inline-flex min-h-11 items-center gap-2 text-sm text-[#E8D39A]"><ArrowRight className="h-4 w-4"/> العودة إلى لوحة الإدارة</Link>
    <header className="mt-5 flex items-center gap-3"><div className="grid h-12 w-12 place-items-center rounded-2xl border border-[#D9BC78]/30 bg-[#D9BC78]/10"><WalletCards className="h-6 w-6 text-[#E8D39A]"/></div><div><h1 className="text-2xl font-black">إعدادات السحب الإلكتروني Payout</h1><p className="mt-1 text-xs text-slate-400">إعداد مزوّد الصرف وربط بياناته من لوحة الإدارة</p></div></header>
    <div className="mt-5 rounded-2xl border border-amber-300/20 bg-amber-300/[.06] p-4 text-xs leading-7 text-amber-100"><ShieldCheck className="ml-1 inline h-4 w-4"/> بيانات الدخول تُرسل إلى Edge Function وتُخزّن مشفّرة AES-GCM. لا تُعرض مرة أخرى ولا تحفظ في المتصفح. لا تفعّل الربط قبل مطابقة مسار الصرف وقالب الطلب مع توثيق مزوّدك الرسمي. لا نعتبر قبول HTTP دليلاً على إتمام التحويل؛ يلزم حقل حالة نجاح واضح.</div>
    <form onSubmit={save} className="mt-5 space-y-4 rounded-2xl border border-[#D9BC78]/20 bg-white/[.045] p-5">
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-slate-300">اسم المزوّد<input value={providerName} onChange={e=>setProviderName(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label><label className="text-xs text-slate-300">نمط المصادقة<select value={authMode} onChange={e=>setAuthMode(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"><option value="hmac_sha256">HMAC-SHA256</option><option value="basic">Basic</option><option value="bearer">Bearer Token</option><option value="api_key">API Key</option><option value="none">بدون مصادقة</option></select></label></div>
      <label className="block text-xs text-slate-300">Base URL<input required value={baseUrl} onChange={e=>setBaseUrl(e.target.value)} placeholder="https://api.provider.ps" className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label>
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-slate-300">مسار تنفيذ الصرف<input required value={payoutPath} onChange={e=>setPayoutPath(e.target.value)} placeholder="/v1/payouts" className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label><label className="text-xs text-slate-300">مسار الاستعلام (اختياري)<input value={statusPath} onChange={e=>setStatusPath(e.target.value)} placeholder="/v1/payouts/{reference}" className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label></div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-slate-300">API Username<input autoComplete="off" value={username} onChange={e=>setUsername(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label><label className="text-xs text-slate-300">API Password<input type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label><label className="text-xs text-slate-300">API Private Key / HMAC Secret<input type="password" autoComplete="new-password" value={privateKey} onChange={e=>setPrivateKey(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label><label className="text-xs text-slate-300">Bearer Token<input type="password" autoComplete="new-password" value={token} onChange={e=>setToken(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label><label className="text-xs text-slate-300">API Key<input type="password" autoComplete="new-password" value={apiKey} onChange={e=>setApiKey(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label></div>
      <div className="grid gap-3 sm:grid-cols-3"><label className="text-xs text-slate-300">اسم هيدر API Key<input value={authHeaderName} onChange={e=>setAuthHeaderName(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label><label className="text-xs text-slate-300">اسم هيدر التوقيع<input value={signatureHeaderName} onChange={e=>setSignatureHeaderName(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label><label className="text-xs text-slate-300">اسم هيدر الوقت<input value={timestampHeaderName} onChange={e=>setTimestampHeaderName(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label></div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-slate-300">مسار حالة النجاح في JSON<input value={statusField} onChange={e=>setStatusField(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label><label className="text-xs text-slate-300">مسار مرجع المزوّد<input value={referenceField} onChange={e=>setReferenceField(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label></div>
      <label className="block text-xs text-slate-300">قيم الحالة التي تعني نجاح الصرف (افصل بفواصل)<input value={successValues} onChange={e=>setSuccessValues(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#071326] px-3 text-sm"/></label>
      <label className="block text-xs text-slate-300">قالب JSON المرسل للمزوّد<textarea rows={7} value={template} onChange={e=>setTemplate(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-[#071326] p-3 font-mono text-xs"/></label>
      <p className="text-[11px] leading-6 text-slate-500">المتغيرات المدعومة: ${'{amount}'}, ${'{mobile}'}, ${'{reference}'}, ${'{currency}'}, ${'{description}'}. هذا القالب لا يفترض حقول LeadersMS غير الموثقة؛ عدّله حسب مستند المزود.</p>
      <label className="flex min-h-11 items-center gap-3 text-xs"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)} className="h-4 w-4 accent-emerald-400"/> تفعيل إرسال طلبات الصرف إلى هذا المزوّد</label>
      <button disabled={busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-[#E6D19B] to-[#B9954D] font-black text-[#101A2A]"><Save className="h-4 w-4"/>{busy?'جارٍ الحفظ...':'حفظ إعدادات Payout مشفّرة'}</button>
      {configured && <p className="text-center text-[11px] text-emerald-300">إعدادات مزوّد محفوظة{savedAt ? ` · ${new Date(savedAt).toLocaleString('ar')}` : ''}. المفاتيح لا تظهر هنا لأسباب أمنية.</p>}
    </form>
  </div></main>;
};
