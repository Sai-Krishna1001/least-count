"use client";

export type SoundName = "turn" | "draw" | "discard" | "call" | "round" | "win" | "error";

interface Tone {
  frequency: number;
  duration: number;
  type: OscillatorType;
  gain: number;
  slideTo?: number;
}

const RECIPES: Record<SoundName, Tone[]> = {
  turn: [
    { frequency: 523.25, duration: 0.16, type: "sine", gain: 0.05 },
    { frequency: 783.99, duration: 0.22, type: "sine", gain: 0.045, slideTo: 880 },
  ],
  draw: [{ frequency: 320, duration: 0.08, type: "triangle", gain: 0.03, slideTo: 420 }],
  discard: [{ frequency: 210, duration: 0.09, type: "triangle", gain: 0.035, slideTo: 160 }],
  call: [
    { frequency: 440, duration: 0.18, type: "sine", gain: 0.05 },
    { frequency: 660, duration: 0.26, type: "sine", gain: 0.05, slideTo: 880 },
  ],
  round: [
    { frequency: 392, duration: 0.2, type: "sine", gain: 0.045 },
    { frequency: 523.25, duration: 0.32, type: "sine", gain: 0.045 },
  ],
  win: [
    { frequency: 523.25, duration: 0.16, type: "sine", gain: 0.05 },
    { frequency: 659.25, duration: 0.16, type: "sine", gain: 0.05 },
    { frequency: 783.99, duration: 0.16, type: "sine", gain: 0.05 },
    { frequency: 1046.5, duration: 0.46, type: "sine", gain: 0.055 },
  ],
  error: [{ frequency: 180, duration: 0.18, type: "sawtooth", gain: 0.025, slideTo: 130 }],
};

let audio: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (audio) return audio;
  const Ctor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  audio = new Ctor();
  return audio;
}

export function playSound(name: SoundName, enabled: boolean): void {
  if (!enabled) return;
  const ctx = context();
  if (!ctx) return;
  if (ctx.state === "suspended") void ctx.resume();
  let start = ctx.currentTime + 0.01;
  for (const tone of RECIPES[name]) {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = tone.type;
    oscillator.frequency.setValueAtTime(tone.frequency, start);
    if (tone.slideTo !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(tone.slideTo, start + tone.duration);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(tone.gain, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.duration);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + tone.duration + 0.02);
    start += tone.duration * 0.8;
  }
}
