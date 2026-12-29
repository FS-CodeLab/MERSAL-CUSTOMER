import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'حدث خطأ غير متوقع أثناء عرض الصفحة.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B162C] text-[#FAF8F3] flex items-center justify-center p-6" dir="rtl">
          <div className="glass-surface max-w-md w-full rounded-2xl p-8 text-center">
            <h1 className="text-xl font-bold text-[#DFC27E]">تعذر تحميل هذه الواجهة</h1>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              واجه النظام خطأ مؤقتاً. يرجى تحديث الصفحة أو العودة إلى الصفحة الرئيسية.
            </p>
            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                onClick={() => window.location.reload()}
                className="gold-btn px-5 py-2.5 rounded-lg text-sm font-semibold"
              >
                إعادة المحاولة
              </button>
              <a
                href="/"
                className="px-5 py-2.5 rounded-lg text-sm border border-white/15 text-slate-200 hover:bg-white/5"
              >
                الرئيسية
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
