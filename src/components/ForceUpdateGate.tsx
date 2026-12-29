import React, { useEffect, useState } from 'react';

const CURRENT_VERSION = '14.0.0';

type RemoteVersion = { version?: string; buildId?: string };

export const ForceUpdateGate: React.FC = () => {
  const [updateRequired, setUpdateRequired] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let active = true;
    const check = async () => {
      if (!active || document.visibilityState === 'hidden') return;
      try {
        const response = await fetch(`/version.json?check=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) return;
        const remote = await response.json() as RemoteVersion;
        if (active && remote.version && remote.version !== CURRENT_VERSION) setUpdateRequired(true);
      } catch {
        // Keep the currently installed app usable while offline; the next online check is automatic.
      }
    };
    void check();
    const interval = window.setInterval(() => void check(), 60_000);
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', check);
    return () => { active = false; window.clearInterval(interval); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('online', check); };
  }, []);

  const reload = async () => {
    setChecking(true);
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      await registration?.update();
    } finally {
      window.location.reload();
    }
  };

  if (!updateRequired) return null;
  return <div dir="rtl" role="alertdialog" aria-modal="true" aria-labelledby="mersal-update-title" className="fixed inset-0 z-[99999] grid place-items-center bg-[#050B15]/95 p-5 backdrop-blur-xl">
    <div className="w-full max-w-md rounded-3xl border border-[#D9BC78]/40 bg-[#10213A] p-7 text-center shadow-2xl">
      <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl border border-[#D9BC78]/40 bg-[#D9BC78]/10 text-3xl">↻</div>
      <h2 id="mersal-update-title" className="text-xl font-black text-[#F2DCA5]">يتوفر تحديث جديد لمِرسال</h2>
      <p className="mt-3 text-sm leading-7 text-slate-200">تم إصدار نسخة أحدث من المنصة. يجب تحديث التطبيق للمتابعة وضمان عمل الخدمات بأحدث إصدار.</p>
      <button type="button" disabled={checking} onClick={() => void reload()} className="mt-6 min-h-12 w-full rounded-xl bg-gradient-to-l from-[#E6D19B] to-[#B9954D] px-4 py-3 font-black text-[#101A2A] disabled:opacity-60">{checking ? 'جارٍ تحديث مِرسال…' : 'تحديث الآن وإعادة التشغيل'}</button>
    </div>
  </div>;
};
