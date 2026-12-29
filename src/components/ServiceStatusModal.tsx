import React from 'react';
import { Clock, PauseCircle, XCircle } from 'lucide-react';
import { PlatformSettings } from '../types';
import { MersalLogo } from './MersalLogo';

interface ServiceStatusModalProps {
  settings: PlatformSettings;
  open: boolean;
  onDismiss: () => void;
  onTrackExistingOrders?: () => void;
}

export const ServiceStatusModal: React.FC<ServiceStatusModalProps> = ({
  settings,
  open,
  onDismiss,
  onTrackExistingOrders,
}) => {
  const status = settings.serviceStatus || 'open';
  if (!open || status === 'open') return null;

  const isClosed = status === 'closed';

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[9960] flex items-center justify-center p-4 bg-[#070E1C]/78 backdrop-blur-md"
    >
      <div className="w-full max-w-md rounded-3xl border border-[#D4AF37]/45 bg-gradient-to-b from-[#10264B]/96 to-[#081122]/98 p-6 text-center text-[#FAF8F3] space-y-4 shadow-2xl">
        <MersalLogo className="w-16 h-16 rounded-2xl border border-[#D4AF37]/60 mx-auto" />

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-amber-500/15 border border-amber-400/40 text-amber-200">
          {isClosed ? <XCircle className="w-4 h-4 text-rose-300" /> : <PauseCircle className="w-4 h-4 text-amber-300" />}
          {isClosed ? 'الخدمة مغلقة حالياً' : 'استقبال الطلبات متوقف مؤقتاً'}
        </div>

        <h2 className="text-xl font-black leading-snug">
          {isClosed ? 'نعتذر، انتهت ساعات استقبال الطلبات الجديدة' : 'نستقبل طلباتك قريباً — ضغط تشغيلي مؤقت'}
        </h2>

        <p className="text-xs text-slate-200 leading-relaxed">
          {settings.serviceClosedReason?.trim() ||
            (isClosed
              ? 'يمكنك متابعة طلباتك الحالية والاطلاع على محفظتك بشكل طبيعي حتى إعادة فتح الخدمة.'
              : 'يقوم فريق مِرسال حالياً بإنهاء الطلبات الجارية لضمان أفضل سرعة توصيل، يرجى المحاولة بعد قليل.')}
        </p>

        {(settings.serviceExpectedReopenAt || settings.serviceHoursNote) && (
          <div className="rounded-2xl bg-white/8 border border-white/12 p-3 text-xs space-y-1">
            {settings.serviceExpectedReopenAt && (
              <p className="inline-flex items-center gap-1.5 font-bold text-[#F5DE8A]">
                <Clock className="w-3.5 h-3.5" />
                العودة المتوقعة: {settings.serviceExpectedReopenAt}
              </p>
            )}
            {settings.serviceHoursNote && (
              <p className="text-slate-300">{settings.serviceHoursNote}</p>
            )}
          </div>
        )}

        <div className="flex flex-col gap-2 pt-2">
          {onTrackExistingOrders && (
            <button
              type="button"
              onClick={() => {
                onTrackExistingOrders();
                onDismiss();
              }}
              className="w-full h-11 rounded-2xl m-orange-btn text-xs font-black"
            >
              تتبّع طلباتي الحالية
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            className="w-full h-11 rounded-2xl border border-white/20 text-xs font-bold text-slate-200 hover:bg-white/10"
          >
            تصفّح التطبيق والمحفظة
          </button>
        </div>
      </div>
    </div>
  );
};
