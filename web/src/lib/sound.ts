const MUTE_KEY = "friendslop_sfx_muted";

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  } catch {
    return null;
  }
}

export function getSfxMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === "true";
  } catch {
    return false;
  }
}

export function setSfxMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? "true" : "false");
  } catch {
    // ignore storage failures
  }
}

function tone(
  audio: AudioContext,
  opts: {
    type: OscillatorType;
    startFreq: number;
    endFreq?: number;
    startAt: number;
    duration: number;
    gain: number;
  },
): void {
  try {
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    const t0 = audio.currentTime + opts.startAt;
    const t1 = t0 + opts.duration;

    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.startFreq, t0);
    if (opts.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.endFreq), t1);
    }

    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(opts.gain, t0 + Math.min(0.012, opts.duration * 0.25));
    amp.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(amp).connect(audio.destination);
    osc.start(t0);
    osc.stop(t1 + 0.01);
  } catch {
    // fail silently
  }
}

export function playCountdownTick(secondsLeft: number): void {
  if (getSfxMuted()) return;
  const audio = getCtx();
  if (!audio) return;

  if (secondsLeft === 10) {
    tone(audio, { type: "sine", startFreq: 520, startAt: 0, duration: 0.07, gain: 0.06 });
    tone(audio, { type: "sine", startFreq: 520, startAt: 0.09, duration: 0.07, gain: 0.06 });
    return;
  }

  if (secondsLeft <= 5 && secondsLeft > 1) {
    tone(audio, { type: "triangle", startFreq: 660, startAt: 0, duration: 0.07, gain: 0.06 });
    return;
  }

  if (secondsLeft === 1) {
    tone(audio, { type: "triangle", startFreq: 880, startAt: 0, duration: 0.07, gain: 0.06 });
  }
}

export function playGameAdvance(): void {
  if (getSfxMuted()) return;
  const audio = getCtx();
  if (!audio) return;

  tone(audio, { type: "sine", startFreq: 440, startAt: 0, duration: 0.07, gain: 0.055 });
  tone(audio, { type: "sine", startFreq: 587, startAt: 0.07, duration: 0.07, gain: 0.055 });
}

export function playReactionPop(): void {
  if (getSfxMuted()) return;
  const audio = getCtx();
  if (!audio) return;

  tone(audio, {
    type: "sine",
    startFreq: 540,
    endFreq: 760,
    startAt: 0,
    duration: 0.08,
    gain: 0.04,
  });
}
