import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { createSupportTicket } from '../services/mersalService';
import { extractFriendlyError } from '../lib/firebase';
import { SupportTicket } from '../types';

export const SupportPage: React.FC = () => {
  const { profile, settings } = useAuth();
  const { showToast } = useToast();
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicket['category']>('order');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      showToast('يرجى تسجيل الدخول لإرسال تذكرة دعم.', 'error');
      return;
    }
    setBusy(true);
    try {
      await createSupportTicket(profile, subject, message, category);
      setSubject('');
      setMessage('');
      showToast('تم إرسال رسالتك إلى فريق الدعم بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#081122] text-[#FAF8F3] p-5 sm:p-8" dir="rtl">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <h1 className="text-2xl font-bold">الدعم الفني والشكاوى</h1>
          <Link to="/" className="text-xs text-[#DFC27E] hover:underline">الرئيسية</Link>
        </div>

        {settings.showSupportContact !== false && (settings.supportPhone || settings.supportEmail || settings.supportWhatsapp || settings.supportWorkingHours) && (
          <div className="glass-surface-subtle rounded-2xl p-4 space-y-2.5 text-xs text-slate-200">
            <p className="font-bold text-[#DFC27E]">{settings.supportContactName || 'إدارة مِرسال الرسمية'}</p>
            {settings.supportWelcomeMsg && <p className="text-slate-300 leading-relaxed">{settings.supportWelcomeMsg}</p>}
            {settings.supportWorkingHours && <p className="text-slate-300">ساعات العمل: {settings.supportWorkingHours}</p>}
            <div className="flex flex-wrap gap-2 pt-1">
              {settings.directCallEnabled !== false && settings.supportPhone && (
                <a href={`tel:${settings.supportPhone}`} className="px-3.5 py-2 rounded-xl bg-[#DFC27E] text-[#081122] font-bold font-mono" dir="ltr">
                  {settings.supportPhone}
                </a>
              )}
              {settings.whatsappEnabled !== false && settings.supportWhatsapp && (
                <a
                  href={`https://wa.me/${settings.supportWhatsapp.replace(/[^\d]/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white font-bold"
                >
                  واتساب مباشر
                </a>
              )}
              {settings.supportEmail && (
                <span className="px-3.5 py-2 rounded-xl bg-white/10 font-mono" dir="ltr">
                  {settings.supportEmail}
                </span>
              )}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="glass-surface rounded-2xl p-6 space-y-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">الموضوع</label>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} className="field-input" required />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">التصنيف</label>
            <select value={category} onChange={(e) => setCategory(e.target.value as SupportTicket['category'])} className="field-input">
              <option value="order">طلب توصيل</option>
              <option value="wallet">المحفظة والمدفوعات</option>
              <option value="captain">بوابة الكابتن</option>
              <option value="merchant">بوابة التاجر</option>
              <option value="complaint">شكوى</option>
              <option value="technical">مشكلة تقنية</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">نص الرسالة</label>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={5} className="field-input" required />
          </div>
          <button disabled={busy} className="gold-btn px-6 py-2.5 rounded-xl text-sm font-semibold">
            {busy ? 'جارٍ الإرسال...' : 'إرسال التذكرة'}
          </button>
        </form>
      </div>
    </div>
  );
};
