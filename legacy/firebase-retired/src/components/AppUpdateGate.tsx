import React, { useCallback, useEffect, useState } from 'react';
import { collection, doc, limit, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck, Sparkles, WifiOff } from 'lucide-react';
import { db } from '../lib/firebase';
import { APP_VERSION, isVersionOlder } from '../lib/pricing';
import { useAuth } from '../context/AuthContext';
import { AppRelease } from '../types';
import { MersalLogo } from './MersalLogo';

const DEFER_KEY_PREFIX = 'mersal_deferred_release_';

type UpdateStage = 'idle' | 'checking' | 'clearing_cache' | 'updating_sw' | 'reloading' | 'error';

export const AppUpdateGate: React.FC = () => {
  const { profile, authReady } = useAuth();
  const [activeRelease, setActiveRelease] = useState<AppRelease | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [swWaiting, setSwWaiting] = useState(false);
  const [serverVersion, setServerVersion] = useState<string>(APP_VERSION);
  const [stage, setStage] = useState<UpdateStage>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  const recordInstallationStatus = useCallback(
    async (release: AppRelease, status: 'notified' | 'installing' | 'installed' | 'failed' | 'deferred', err?: string) => {
      if (!profile?.uid) return;
      try {
        const instId = `${release.id}_${profile.uid}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
        await setDoc(
          doc(db, 'app_update_installations', instId),
          {
            id: instId,
            releaseId: release.id,
            version: release.version,
            userId: profile.uid,
            userName: profile.fullName || 'مستخدم مرسال',
            userRole: profile.role,
            previousVersion: APP_VERSION,
            status,
            ...(err ? { errorMessage: err.slice(0, 280) } : {}),
            deviceInfo: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 180) : 'web',
            updatedAt: new Date().toISOString(),
          },
          { merge: true },
        );
      } catch {
        // Non-blocking telemetry failure must never trap user
      }
    },
    [profile],
  );

  // Check /version.json periodically & on visibility change
  const checkServerVersion = useCallback(async () => {
    try {
      const resp = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) return;
      const data = (await resp.json()) as { version?: string };
      if (data?.version) setServerVersion(data.version);
    } catch {
      // Offline or unreachable — stay silent and preserve current session
    }
  }, []);

  useEffect(() => {
    checkServerVersion();
    const timer = window.setInterval(checkServerVersion, 5 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkServerVersion();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [checkServerVersion]);

  // Listen for Service Worker waiting state
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let cancelled = false;
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!reg || cancelled) return;
        if (reg.waiting) setSwWaiting(true);
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              setSwWaiting(true);
            }
          });
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Subscribe to published releases from Firestore
  useEffect(() => {
    if (!authReady) return;
    const unsub = onSnapshot(
      query(collection(db, 'app_releases'), where('status', '==', 'published'), limit(10)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as AppRelease)
          .sort((a, b) => (b.releasedAt || b.updatedAt).localeCompare(a.releasedAt || a.updatedAt));
        const userRole = profile?.role;
        const match = list.find((r) => {
          const roleMatches =
            r.targetRoles?.includes('all') ||
            (userRole && r.targetRoles?.includes(userRole));
          if (!roleMatches) return false;
          if (r.effectiveAt && new Date(r.effectiveAt).getTime() > Date.now()) return false;
          return isVersionOlder(APP_VERSION, r.version) ||
            (r.minAllowedVersion ? isVersionOlder(APP_VERSION, r.minAllowedVersion) : false);
        });
        setActiveRelease(match || null);
      },
      () => {},
    );
    return () => unsub();
  }, [authReady, profile?.role]);

  // Determine whether modal should show and if it is forced
  const hasServerUpdate = isVersionOlder(APP_VERSION, serverVersion);
  const isForcedByRelease = Boolean(
    activeRelease &&
      (activeRelease.isForceUpdate ||
        (activeRelease.minAllowedVersion && isVersionOlder(APP_VERSION, activeRelease.minAllowedVersion))),
  );

  const isDeferred = activeRelease
    ? !isForcedByRelease && localStorage.getItem(`${DEFER_KEY_PREFIX}${activeRelease.id}`) === '1'
    : false;

  const shouldShowModal =
    (activeRelease && !isDeferred && (!dismissed || isForcedByRelease)) ||
    (!activeRelease && (swWaiting || hasServerUpdate) && !dismissed);

  useEffect(() => {
    if (activeRelease && shouldShowModal) {
      recordInstallationStatus(activeRelease, 'notified');
    }
  }, [activeRelease?.id, shouldShowModal]);

  const handleInstallUpdate = async () => {
    if (!navigator.onLine) {
      setStage('error');
      setErrorMsg('لا يوجد اتصال بالإنترنت حالياً. تحقق من الشبكة ثم اضغط إعادة المحاولة.');
      if (activeRelease) recordInstallationStatus(activeRelease, 'failed', 'offline');
      return;
    }

    setErrorMsg('');
    setStage('checking');
    if (activeRelease) await recordInstallationStatus(activeRelease, 'installing');

    try {
      // Safe cache refresh ONLY — never clear localStorage or IndexedDB
      setStage('clearing_cache');
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => !k.includes('google-fonts') && !k.includes('gstatic-fonts'))
            .map((k) => caches.delete(k)),
        );
      }

      setStage('updating_sw');
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update();
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        }
      }

      if (activeRelease) {
        await recordInstallationStatus(activeRelease, 'installed');
      }

      setStage('reloading');
      window.setTimeout(() => {
        const url = new URL(window.location.href);
        url.searchParams.set('v', activeRelease?.version || serverVersion || String(Date.now()));
        window.location.replace(url.toString());
      }, 650);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر إتمام التحديث مؤقتاً.';
      setStage('error');
      setErrorMsg(msg);
      if (activeRelease) await recordInstallationStatus(activeRelease, 'failed', msg);
    }
  };

  const handleDefer = () => {
    if (isForcedByRelease) return;
    if (activeRelease) {
      localStorage.setItem(`${DEFER_KEY_PREFIX}${activeRelease.id}`, '1');
      recordInstallationStatus(activeRelease, 'deferred');
    }
    setDismissed(true);
  };

  if (!shouldShowModal) return null;

  const displayVersion = activeRelease?.version || serverVersion;
  const stageLabels: Record<UpdateStage, string> = {
    idle: '',
    checking: 'جارٍ التحقق من الإصدار الجديد...',
    clearing_cache: 'جارٍ تحديث ملفات التطبيق بأمان دون مسح بياناتك...',
    updating_sw: 'جارٍ تفعيل مشغّل الخدمة المحدّث...',
    reloading: 'جارٍ إعادة تشغيل مِرسال بالإصدار الجديد...',
    error: errorMsg || 'تعذّر تثبيت التحديث.',
  };

  return (
    <div
      className="fixed inset-0 z-[9990] flex items-center justify-center p-4 bg-[#070E1C]/82 backdrop-blur-md"
      dir="rtl"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-3xl border border-[#D4AF37]/45 bg-gradient-to-b from-[#10264B]/95 to-[#081122]/98 p-6 shadow-2xl text-[#FAF8F3] space-y-5">
        <div className="flex items-center gap-3">
          <MersalLogo className="w-12 h-12 rounded-2xl border border-[#D4AF37]/60 shrink-0" />
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black text-[#F5DE8A]">
              <Sparkles className="w-3.5 h-3.5" />
              {isForcedByRelease ? 'تحديث إلزامي للمنصة' : 'يتوفر إصدار جديد من مِرسال'}
            </div>
            <h2 className="text-lg font-extrabold leading-snug">
              {activeRelease?.title || `ترقية مِرسال إلى الإصدار ${displayVersion}`}
            </h2>
          </div>
        </div>

        <div className="rounded-2xl bg-white/6 border border-white/10 p-3.5 flex items-center justify-between text-xs">
          <div>
            <p className="text-slate-400">الإصدار الحالي</p>
            <p className="font-mono font-bold text-slate-200 mt-0.5">v{APP_VERSION}</p>
          </div>
          <div className="h-6 w-px bg-white/15" />
          <div className="text-left">
            <p className="text-[#F5DE8A]">الإصدار الجديد</p>
            <p className="font-mono font-black text-[#FDBA74] mt-0.5">v{displayVersion}</p>
          </div>
        </div>

        <p className="text-xs text-slate-200 leading-relaxed">
          {activeRelease?.description ||
            'تم إصدار تحسينات مهمة لرفع الأداء واستقرار المحافظ والتتبع المباشر. يرجى التحديث الآن للاستمرار بأفضل تجربة.'}
        </p>

        {activeRelease && activeRelease.features?.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold text-[#F5DE8A]">أبرز المزايا الجديدة:</p>
            <ul className="space-y-1 text-xs text-slate-200">
              {activeRelease.features.slice(0, 5).map((f, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {activeRelease && activeRelease.fixes?.length > 0 && (
          <div className="space-y-1">
            <p className="text-[11px] font-bold text-slate-300">الإصلاحات والتحسينات:</p>
            <ul className="space-y-1 text-[11px] text-slate-300">
              {activeRelease.fixes.slice(0, 4).map((fx, idx) => (
                <li key={idx}>• {fx}</li>
              ))}
            </ul>
          </div>
        )}

        {stage !== 'idle' && (
          <div
            className={`rounded-xl p-3 text-xs font-bold flex items-center gap-2 ${
              stage === 'error'
                ? 'bg-rose-500/15 border border-rose-400/40 text-rose-200'
                : 'bg-[#c2410c]/20 border border-[#f59e0b]/45 text-[#fde68a]'
            }`}
          >
            {stage === 'error' ? (
              <WifiOff className="w-4 h-4 shrink-0" />
            ) : (
              <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
            )}
            <span>{stageLabels[stage]}</span>
          </div>
        )}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={stage !== 'idle' && stage !== 'error'}
            onClick={handleInstallUpdate}
            className="flex-1 h-12 rounded-2xl m-orange-btn text-sm font-black inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${stage !== 'idle' && stage !== 'error' ? 'animate-spin' : ''}`} />
            {stage === 'error' ? 'إعادة المحاولة' : isForcedByRelease ? 'تحديث الآن للمتابعة' : 'تحديث الآن'}
          </button>
          {!isForcedByRelease && (
            <button
              type="button"
              disabled={stage !== 'idle' && stage !== 'error'}
              onClick={handleDefer}
              className="px-4 h-12 rounded-2xl border border-white/20 text-xs font-bold text-slate-200 hover:bg-white/10"
            >
              لاحقاً
            </button>
          )}
        </div>

        <div className="flex items-center justify-center gap-1.5 text-[10px] text-slate-400">
          {isForcedByRelease ? (
            <>
              <AlertTriangle className="w-3 h-3 text-[#F5DE8A]" />
              <span>لا يمكن تجاوز هذا التحديث لأنه مطلوب لضمان سلامة العمليات المالية.</span>
            </>
          ) : (
            <>
              <ShieldCheck className="w-3 h-3 text-emerald-400" />
              <span>تحديث آمن يحافظ على جلستك وبياناتك بالكامل.</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
