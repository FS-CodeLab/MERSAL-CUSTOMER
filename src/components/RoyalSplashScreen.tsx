import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { MersalLogo } from './MersalLogo';

const SESSION_KEY = 'mersal_splash_shown_v4';

export const RoyalSplashScreen: React.FC<{
  ready?: boolean;
  subtitle?: string;
  forceShow?: boolean;
}> = ({ ready = true, subtitle = 'مِرسال... طريقك الأسرع للوصول.', forceShow = false }) => {
  const [visible, setVisible] = useState(() => {
    if (forceShow) return true;
    try {
      return sessionStorage.getItem(SESSION_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (!visible || !ready) return;
    const fadeTimer = window.setTimeout(() => setFading(true), 950);
    const hideTimer = window.setTimeout(() => {
      try {
        sessionStorage.setItem(SESSION_KEY, '1');
      } catch {
        // ignore storage errors
      }
      setVisible(false);
    }, 1350);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, [visible, ready]);

  if (!visible) return null;

  return (
    <div
      dir="rtl"
      className={`fixed inset-0 z-[9995] flex flex-col items-center justify-between px-6 py-12 bg-gradient-to-b from-[#070E1C] via-[#10264B] to-[#081122] text-[#FAF8F3] transition-opacity duration-400 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="w-full max-w-sm flex items-center justify-center pt-6">
        <div className="px-3.5 py-1.5 rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[11px] font-bold text-[#F5DE8A]">
          منصة التوصيل واللوجستيات — غزة
        </div>
      </div>

      <div className="flex flex-col items-center text-center space-y-5">
        <div className="relative">
          <div className="absolute -inset-4 rounded-full bg-gradient-to-tr from-[#FF7900]/30 to-[#D4AF37]/25 blur-2xl" />
          <MersalLogo className="relative w-24 h-24 rounded-3xl border-2 border-[#D4AF37] shadow-2xl" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-4xl font-black tracking-tight gold-gradient-text">مِرسال</h1>
          <p className="text-sm font-bold text-slate-200">{subtitle}</p>
        </div>

        {/* Animated Delivery Road & Arrow */}
        <div className="relative w-56 h-1.5 rounded-full bg-white/10 overflow-hidden">
          <div className="animate-mersal-road absolute inset-y-0 w-24 rounded-full bg-gradient-to-l from-[#FF7900] via-[#F5DE8A] to-transparent flex items-center justify-start pl-1">
            <ArrowLeft className="w-3 h-3 text-[#081122]" />
          </div>
        </div>
      </div>

      <div className="text-center space-y-1 pb-2">
        <p className="text-xs font-extrabold text-[#F5DE8A]">إدارة م. فراس سحويل</p>
        <p className="text-[10px] text-slate-400">شركة الركن لتكنولوجيا المعلومات</p>
      </div>
    </div>
  );
};
