import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ConfirmOptions {
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone) => void;
  confirmAction: (opts: ConfirmOptions) => Promise<boolean>;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<{
    opts: ConfirmOptions;
    resolve: (v: boolean) => void;
  } | null>(null);

  const showToast = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const confirmAction = useCallback((opts: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ opts, resolve });
    });
  }, []);

  const closeConfirm = (result: boolean) => {
    if (confirmState) {
      confirmState.resolve(result);
      setConfirmState(null);
    }
  };

  return (
    <ToastContext.Provider value={{ showToast, confirmAction }}>
      {children}

      {/* In-app toast stack */}
      <div className="fixed bottom-5 left-5 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2.5rem)]" dir="rtl">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`glass-surface rounded-xl px-4 py-3 flex items-start gap-3 shadow-xl border ${
              t.tone === 'success'
                ? 'border-emerald-400/35 text-emerald-100'
                : t.tone === 'error'
                ? 'border-rose-400/35 text-rose-100'
                : 'border-[#C8A252]/35 text-[#FAF8F3]'
            }`}
          >
            {t.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : t.tone === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-[#DFC27E] shrink-0 mt-0.5" />
            )}
            <p className="text-sm leading-relaxed flex-1">{t.message}</p>
            <button
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-slate-400 hover:text-white shrink-0"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* In-app confirmation modal replacing native window.confirm */}
      {confirmState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040914]/80 backdrop-blur-sm p-4" dir="rtl">
          <div className="glass-surface w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-[#FAF8F3]">{confirmState.opts.title}</h3>
            <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">{confirmState.opts.description}</p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                onClick={() => closeConfirm(false)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-white/15 text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap"
              >
                {confirmState.opts.cancelText || 'إلغاء'}
              </button>
              <button
                onClick={() => closeConfirm(true)}
                className={`px-4 py-2 text-sm font-semibold rounded-lg transition-opacity whitespace-nowrap ${
                  confirmState.opts.danger
                    ? 'bg-rose-600 text-white hover:bg-rose-500'
                    : 'gold-btn'
                }`}
              >
                {confirmState.opts.confirmText || 'تأكيد'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
};

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
