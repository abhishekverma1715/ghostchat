/**
 * Lightweight Web Audio API synthesized ringtones (zero external MP3 assets).
 * Gracefully no-ops if autoplay policies block audio before user interaction.
 */

export interface RingtoneController {
  stop: () => void;
}

function playTonePulse(
  ctx: AudioContext,
  freqA: number,
  freqB: number,
  durationSec: number,
  gainPeak: number
): void {
  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.03);
  gain.gain.setValueAtTime(gainPeak, now + Math.max(0.04, durationSec - 0.08));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  gain.connect(ctx.destination);

  const oscA = ctx.createOscillator();
  oscA.type = 'sine';
  oscA.frequency.setValueAtTime(freqA, now);
  oscA.connect(gain);

  const oscB = ctx.createOscillator();
  oscB.type = 'sine';
  oscB.frequency.setValueAtTime(freqB, now);
  oscB.connect(gain);

  oscA.start(now);
  oscB.start(now);
  oscA.stop(now + durationSec + 0.02);
  oscB.stop(now + durationSec + 0.02);
}

export function startRingtone(mode: 'incoming' | 'outgoing'): RingtoneController {
  if (typeof window === 'undefined') {
    return { stop: () => undefined };
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    return { stop: () => undefined };
  }

  let ctx: AudioContext | null = null;
  let intervalId: number | null = null;
  let stopped = false;

  const trigger = () => {
    if (stopped || !ctx) return;
    try {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
      if (mode === 'incoming') {
        // Gentle dual-tone ring
        playTonePulse(ctx, 440, 480, 0.75, 0.055);
      } else {
        // Soft classic outgoing ringback
        playTonePulse(ctx, 425, 425, 0.65, 0.03);
      }
    } catch {
      // Ignore audio autoplay restrictions
    }
  };

  try {
    ctx = new AudioCtx();
    trigger();
    intervalId = window.setInterval(trigger, mode === 'incoming' ? 2200 : 3000);
  } catch {
    return { stop: () => undefined };
  }

  return {
    stop: () => {
      stopped = true;
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
      if (ctx) {
        void ctx.close().catch(() => undefined);
        ctx = null;
      }
    },
  };
}
