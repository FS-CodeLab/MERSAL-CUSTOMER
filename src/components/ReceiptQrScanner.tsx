import React, { useEffect, useRef, useState } from 'react';
import { Camera, QrCode, X } from 'lucide-react';
import { normalizeReceiptReference } from '../lib/pricing';

interface ReceiptQrScannerProps {
  open: boolean;
  onClose: () => void;
  onDetected: (normalizedRef: string, rawValue: string) => void;
}

export const ReceiptQrScanner: React.FC<ReceiptQrScannerProps> = ({ open, onClose, onDetected }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [statusMsg, setStatusMsg] = useState('جارٍ تشغيل الكاميرا...');
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let timerId: number | null = null;
    let stopped = false;

    const start = async () => {
      setUnsupported(false);
      setStatusMsg('جارٍ طلب إذن الكاميرا لمسح رمز QR على الوصل...');
      if (!navigator.mediaDevices?.getUserMedia) {
        setUnsupported(true);
        setStatusMsg('المتصفح الحالي لا يدعم تشغيل الكاميرا مباشرة. يمكنك إدخال الرقم المرجعي يدوياً.');
        return;
      }

      const Detector = (window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
        };
      }).BarcodeDetector;

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        if (!Detector) {
          setUnsupported(true);
          setStatusMsg(
            'القراءة التلقائية لرموز QR غير مدعومة على هذا المتصفح (مثل Safari القديم). يرجى قراءة الرقم من الوصل وإدخاله يدوياً.',
          );
          return;
        }

        const detector = new Detector({ formats: ['qr_code', 'code_128', 'ean_13'] });
        setStatusMsg('وجّه الكاميرا نحو رمز QR أو الباركود في وصل الدفع...');

        const scan = async () => {
          if (stopped || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const raw = codes?.[0]?.rawValue?.trim();
            if (raw) {
              // Extract likely reference substring from URL/JSON/plain QR payload
              const refMatch = raw.match(/(?:ref|reference|tx|id)[=:"\s]*([A-Za-z0-9\-_]{4,40})/i);
              const candidate = refMatch ? refMatch[1] : raw;
              const normalized = normalizeReceiptReference(candidate);
              if (normalized.length >= 3) {
                onDetected(normalized, raw);
                onClose();
                return;
              }
            }
          } catch {
            // Keep scanning
          }
          timerId = window.setTimeout(scan, 450);
        };
        timerId = window.setTimeout(scan, 450);
      } catch {
        setUnsupported(true);
        setStatusMsg('تعذّر الوصول إلى الكاميرا (تم رفض الإذن أو لا توجد كاميرا). يمكنك إدخال الرقم المرجعي يدوياً.');
      }
    };

    start();

    return () => {
      stopped = true;
      if (timerId !== null) window.clearTimeout(timerId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [open, onClose, onDetected]);

  if (!open) return null;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[9980] flex items-center justify-center p-4 bg-[#070E1C]/80 backdrop-blur-md"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-sm rounded-3xl border border-[#D4AF37]/45 bg-[#0B192C] text-[#FAF8F3] p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-black text-[#F5DE8A]">
            <QrCode className="w-4 h-4" />
            <span>مسح الوصل بالكاميرا</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative aspect-square rounded-2xl overflow-hidden bg-black/70 border border-white/15 flex items-center justify-center">
          <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
          <div className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-[#FF7900]/90 shadow-[0_0_0_999px_rgba(7,14,28,0.45)]" />
          {unsupported && (
            <div className="absolute inset-0 bg-[#0B192C]/92 p-5 flex flex-col items-center justify-center text-center space-y-2">
              <Camera className="w-10 h-10 text-[#F5DE8A]" />
              <p className="text-xs text-slate-200 leading-relaxed">{statusMsg}</p>
            </div>
          )}
        </div>

        {!unsupported && (
          <p className="text-xs text-center text-slate-300 leading-relaxed">{statusMsg}</p>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full h-11 rounded-2xl border border-white/20 text-xs font-bold hover:bg-white/10"
        >
          إغلاق والإدخال يدوياً
        </button>
      </div>
    </div>
  );
};
