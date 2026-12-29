import React from 'react';
import { Link } from 'react-router-dom';

export const PrivacyPage: React.FC = () => (
  <div className="min-h-screen bg-[#081122] text-[#FAF8F3] p-6 sm:p-10" dir="rtl">
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <h1 className="text-2xl font-bold">سياسة الخصوصية</h1>
        <Link to="/" className="text-xs text-[#DFC27E] hover:underline">الرئيسية</Link>
      </div>
      <div className="glass-surface rounded-2xl p-6 sm:p-8 space-y-4 text-sm text-slate-300 leading-relaxed">
        <p>تلتزم منصة مِرسال للنقليات والخدمات اللوجستية بحماية خصوصية بيانات المواطنين والكباتن والتجار.</p>
        <p>تُستخدم أرقام الهواتف وعناوين الاستلام والتسليم حصرياً لتنفيذ الطلبات، التواصل التشغيلي، التحقق من التحويلات المالية الداخلية، ومنع إساءة الاستخدام.</p>
        <p>لا تُشارك البيانات الشخصية مع أي طرف غير ذي صلة بالطلب، وتخضع جميع العمليات الحساسة لقواعد صلاحيات وسجل تدقيق إداري.</p>
      </div>
    </div>
  </div>
);

export const TermsPage: React.FC = () => (
  <div className="min-h-screen bg-[#081122] text-[#FAF8F3] p-6 sm:p-10" dir="rtl">
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <h1 className="text-2xl font-bold">الشروط والأحكام</h1>
        <Link to="/" className="text-xs text-[#DFC27E] hover:underline">الرئيسية</Link>
      </div>
      <div className="glass-surface rounded-2xl p-6 sm:p-8 space-y-4 text-sm text-slate-300 leading-relaxed">
        <p>باستخدامك لمنصة مِرسال فإنك توافق على سياسات التسعير والتوزيع والمحافظ المالية المعتمدة من إدارة المنصة.</p>
        <p>لا يُسمح للكباتن أو المنشآت التجارية باستقبال الطلبات قبل إتمام الاعتماد الإداري الرسمي.</p>
        <p>جميع الحركات المالية داخل المحفظة نهائية وموثقة في دفتر الحسابات، ولا تُلغى إلا عبر عملية عكس مالي إداري موثق.</p>
      </div>
    </div>
  </div>
);

export const NotFoundPage: React.FC = () => (
  <div className="min-h-screen bg-[#081122] text-[#FAF8F3] flex items-center justify-center p-6" dir="rtl">
    <div className="glass-surface max-w-md w-full rounded-2xl p-8 text-center">
      <p className="font-mono text-5xl font-bold gold-gradient-text">404</p>
      <h1 className="mt-3 text-xl font-bold">الصفحة غير موجودة</h1>
      <p className="mt-2 text-sm text-slate-400">الرابط المطلوب غير متوفر أو تم نقله.</p>
      <Link to="/" className="mt-6 inline-block gold-btn px-6 py-2.5 rounded-xl text-sm font-semibold">
        العودة للرئيسية
      </Link>
    </div>
  </div>
);
