import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, Volume2, VolumeX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { markNotificationRead } from '../services/mersalService';
import { formatDateTime } from '../lib/pricing';
import { loadSoundPrefs, playMersalSound, saveSoundPrefs, SoundPrefs } from '../lib/soundAlerts';

export const NotificationsPage: React.FC = () => {
  const { notifications } = useAuth();
  const { showToast } = useToast();
  const [soundPrefs, setSoundPrefs] = useState<SoundPrefs>(() => loadSoundPrefs());
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );

  const updatePrefs = (next: SoundPrefs) => {
    setSoundPrefs(next);
    saveSoundPrefs(next);
  };

  const requestNotifPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('المتصفح لا يدعم إشعارات النظام.', 'info');
      return;
    }
    const res = await Notification.requestPermission();
    setPerm(res);
    showToast(
      res === 'granted' ? 'تم تفعيل إشعارات مِرسال بنجاح!' : 'تم رفض إذن الإشعارات من المتصفح.',
      res === 'granted' ? 'success' : 'info',
    );
  };

  return (
    <div className="min-h-screen bg-[#081122] text-[#FAF8F3] p-5 sm:p-8" dir="rtl">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-[#DFC27E]" />
            <h1 className="text-xl font-bold">الإشعارات والتنبيهات الصوتية</h1>
          </div>
          <Link to="/citizen" className="text-xs text-[#DFC27E] hover:underline">العودة للبوابة</Link>
        </div>

        {/* Sound & Push Preferences */}
        <div className="glass-surface rounded-2xl p-5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-black">
              {soundPrefs.enabled ? (
                <Volume2 className="w-4 h-4 text-[#DFC27E]" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-400" />
              )}
              <span>الأصوات المميزة للتنبيهات</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => updatePrefs({ ...soundPrefs, enabled: !soundPrefs.enabled })}
                className={`px-3 py-1.5 rounded-lg border font-bold ${
                  soundPrefs.enabled
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-white/15 bg-white/5 text-slate-300'
                }`}
              >
                {soundPrefs.enabled ? 'مفعّلة' : 'مكتومة'}
              </button>
              <button
                type="button"
                onClick={() => playMersalSound('new_order')}
                className="px-3 py-1.5 rounded-lg border border-[#C8A252]/40 text-[#DFC27E] font-bold"
              >
                تجربة الصوت
              </button>
              {perm !== 'granted' && perm !== 'unsupported' && (
                <button
                  type="button"
                  onClick={requestNotifPermission}
                  className="gold-btn px-3 py-1.5 rounded-lg font-black"
                >
                  تفعيل إشعارات مِرسال
                </button>
              )}
            </div>
          </div>
          <label className="flex items-center gap-3">
            <span className="text-slate-300 whitespace-nowrap">مستوى الصوت</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={soundPrefs.volume}
              onChange={(e) => updatePrefs({ ...soundPrefs, volume: Number(e.target.value) })}
              className="w-full accent-[#D4AF37]"
            />
            <span className="font-mono w-10 text-left">{Math.round(soundPrefs.volume * 100)}%</span>
          </label>
        </div>

        <div className="glass-surface rounded-2xl divide-y divide-white/8">
          {notifications.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">لا توجد إشعارات حالياً.</div>
          ) : (
            notifications.map((n) => (
              <div key={n.id} className={`p-5 flex items-start justify-between gap-4 ${n.isRead ? 'opacity-70' : ''}`}>
                <div>
                  <p className="text-sm font-semibold text-[#FAF8F3]">{n.title}</p>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">{n.body}</p>
                  <p className="mt-1.5 text-[11px] text-slate-500">{formatDateTime(n.createdAt)}</p>
                </div>
                {!n.isRead && (
                  <button
                    onClick={() => markNotificationRead(n.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#C8A252]/30 text-[11px] text-[#DFC27E] whitespace-nowrap"
                  >
                    <Check className="w-3 h-3" /> مقروء
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
