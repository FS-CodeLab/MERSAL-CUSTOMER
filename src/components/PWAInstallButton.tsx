import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, RefreshCw, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWA';

export const PWAInstallButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [waitingSW, setWaitingSW] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!reg) return;
        if (reg.waiting) setWaitingSW(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              setWaitingSW(nw);
            }
          });
        });
      })
      .catch(() => {});
  }, []);

  const handleInstallClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    if (isIOS) setShowIOSGuide(true);
    else setShowInstallGuide(true);
  };

  const handleUpdateNow = () => {
    if (waitingSW) {
      waitingSW.postMessage({ type: 'SKIP_WAITING' });
    }
    window.location.reload();
  };

  return (
    <>
      {waitingSW && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-80 z-50 rounded-2xl border-2 border-[#D4AF37] bg-[#0B162C] text-white p-3.5 shadow-2xl flex items-center justify-between gap-2" dir="rtl">
          <span className="text-xs font-black">يتوفر إصدار جديد من تطبيق مِرسال</span>
          <button
            type="button"
            onClick={handleUpdateNow}
            className="gold-btn px-3 py-1.5 rounded-xl text-[11px] font-black inline-flex items-center gap-1 shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            تحديث الآن
          </button>
        </div>
      )}

      {isInstalled ? (
        <span
          className={`inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0 ${className}`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          التطبيق مثبت
        </span>
      ) : isInstallable ? (
        <button
          type="button"
          onClick={install}
          className={`inline-flex items-center gap-2 rounded-lg border border-[#C8A252]/40 bg-[#C8A252]/10 px-3.5 py-2 text-xs font-black text-[#EED9A4] hover:bg-[#C8A252]/20 transition-colors whitespace-nowrap shrink-0 ${className}`}
        >
          <Download className="w-3.5 h-3.5" />
          تثبيت تطبيق مِرسال الآن
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className={`inline-flex items-center gap-2 rounded-lg border border-[#C8A252]/35 bg-[#C8A252]/10 px-3.5 py-2 text-xs font-black text-[#EED9A4] hover:bg-[#C8A252]/20 transition-colors whitespace-nowrap shrink-0 ${className}`}
          aria-label="تثبيت تطبيق مِرسال على الجهاز"
        >
          <Download className="w-3.5 h-3.5" />
          تثبيت تطبيق مِرسال
        </button>
      )}


      {showInstallGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" dir="rtl" role="dialog" aria-modal="true" aria-labelledby="mersal-install-title">
          <div className="glass-surface w-full max-w-sm rounded-2xl border border-[#D9BC78]/25 p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 id="mersal-install-title" className="text-base font-bold text-[#FAF8F3]">تثبيت مِرسال على جهازك</h3>
              <button type="button" onClick={() => setShowInstallGuide(false)} className="min-h-11 min-w-11 grid place-items-center text-slate-400 hover:text-white" aria-label="إغلاق"><X className="w-4 h-4" /></button>
            </div>
            <p className="mt-3 text-sm leading-7 text-slate-300">اضغط زر «تثبيت تطبيق مِرسال الآن» لفتح نافذة التثبيت الرسمية من المتصفح. لا يمكن للمواقع تثبيت التطبيقات بصمت دون موافقة المستخدم.</p>
            <p className="mt-2 text-xs leading-6 text-slate-400">على Chrome وEdge سيظهر طلب التثبيت عندما يسمح المتصفح بذلك. على iPhone وiPad يفرض نظام iOS استخدام قائمة المشاركة ثم «إضافة إلى الشاشة الرئيسية». يجب فتح مِرسال عبر اتصال HTTPS.</p>
            <button type="button" onClick={() => setShowInstallGuide(false)} className="mt-5 min-h-11 w-full gold-btn rounded-lg py-2.5 text-sm font-semibold">حسناً</button>
          </div>
        </div>
      )}

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" dir="rtl">
          <div className="glass-surface w-full max-w-sm rounded-2xl p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#FAF8F3]">تثبيت تطبيق مِرسال على آيفون / آيباد</h3>
              <button type="button" onClick={() => setShowIOSGuide(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="mt-4 space-y-2.5 text-sm text-slate-300 leading-relaxed list-decimal list-inside">
              <li>اضغط على زر المشاركة (Share) في شريط متصفح Safari.</li>
              <li>مرّر للأسفل واختر «إضافة إلى الشاشة الرئيسية».</li>
              <li>أكد التثبيت لفتح مِرسال كتطبيق مستقل سريع.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full gold-btn rounded-lg py-2.5 text-sm font-semibold"
            >
              حسناً
            </button>
          </div>
        </div>
      )}
    </>
  );
};
