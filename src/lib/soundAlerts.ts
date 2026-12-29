// Web Audio distinct, subtle notification tones per MERSAL event type

export type SoundEventType =
  | 'new_order'
  | 'new_message'
  | 'payment_success'
  | 'admin_alert'
  | 'order_update';

export interface SoundPrefs {
  enabled: boolean;
  volume: number; // 0..1
  events: Record<SoundEventType, boolean>;
}

const STORAGE_KEY = 'mersal_sound_prefs_v1';

export const DEFAULT_SOUND_PREFS: SoundPrefs = {
  enabled: true,
  volume: 0.45,
  events: {
    new_order: true,
    new_message: true,
    payment_success: true,
    admin_alert: true,
    order_update: true,
  },
};

export function loadSoundPrefs(): SoundPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SOUND_PREFS;
    const parsed = JSON.parse(raw) as Partial<SoundPrefs>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      volume: typeof parsed.volume === 'number' ? Math.min(1, Math.max(0, parsed.volume)) : 0.45,
      events: {
        ...DEFAULT_SOUND_PREFS.events,
        ...(parsed.events || {}),
      },
    };
  } catch {
    return DEFAULT_SOUND_PREFS;
  }
}

export function saveSoundPrefs(prefs: SoundPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota
  }
}

export function playMersalSound(type: SoundEventType): void {
  try {
    const prefs = loadSoundPrefs();
    if (!prefs.enabled || !prefs.events[type] || prefs.volume <= 0) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const patterns: Record<SoundEventType, Array<{ freq: number; dur: number; delay: number }>> = {
      new_order: [
        { freq: 523.25, dur: 0.14, delay: 0 },
        { freq: 659.25, dur: 0.14, delay: 0.15 },
        { freq: 783.99, dur: 0.24, delay: 0.3 },
      ],
      new_message: [
        { freq: 587.33, dur: 0.1, delay: 0 },
        { freq: 880, dur: 0.16, delay: 0.12 },
      ],
      payment_success: [
        { freq: 523.25, dur: 0.12, delay: 0 },
        { freq: 783.99, dur: 0.28, delay: 0.13 },
      ],
      admin_alert: [
        { freq: 440, dur: 0.15, delay: 0 },
        { freq: 440, dur: 0.15, delay: 0.22 },
      ],
      order_update: [{ freq: 698.46, dur: 0.18, delay: 0 }],
    };

    for (const note of patterns[type]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type === 'admin_alert' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.delay);
      gain.gain.setValueAtTime(0.001, now + note.delay);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.01, prefs.volume * 0.25), now + note.delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.delay + note.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.delay);
      osc.stop(now + note.delay + note.dur + 0.02);
    }
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Browser autoplay policies may block sound before interaction
  }
}
