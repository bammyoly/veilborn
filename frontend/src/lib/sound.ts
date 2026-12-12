import { useCallback, useEffect, useState } from 'react';

type Effect = 'click' | 'summon' | 'challenge' | 'unmask' | 'select';
const KEY = 'veilborn-sound-enabled-v1';
const MUSIC_URL = `${import.meta.env.BASE_URL}audio/music.mp3`;
let context: AudioContext | null = null;
let master: GainNode | null = null;
let music: HTMLAudioElement | null = null;
let wantsAudio = false;
let playPending = false;

function tone(frequency: number, at: number, duration: number, volume: number, type: OscillatorType = 'sine') {
  if (!context || !master) return;
  const oscillator = context.createOscillator(), gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, at);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.035);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  oscillator.connect(gain);
  gain.connect(master);
  oscillator.start(at);
  oscillator.stop(at + duration + 0.02);
}

function start() {
  wantsAudio = true;
  // Start the track directly from the user's interaction; browsers can block
  // playback without a gesture. A failed play is retried on the next interaction.
  try {
    if (!music) {
      music = new Audio(MUSIC_URL);
      music.loop = true;
      music.volume = 0.3;
      music.preload = 'metadata';
    }
    if (music.paused && !playPending) {
      playPending = true;
      void music.play().then(() => {
        // Muting or hiding the tab while play() was pending must stay muted.
        if (!wantsAudio) music?.pause();
      }).catch(() => {
        // Missing file, denied autoplay or unsupported media: effects still work.
      }).finally(() => { playPending = false; });
    }
  } catch { playPending = false; }

  try {
    if (!context) {
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.7;
      master.connect(context.destination);
    }
    void context.resume().catch(() => {});
  } catch { /* Audio effects are optional; unsupported browsers remain usable. */ }
}

function stop() {
  wantsAudio = false;
  music?.pause();
  if (context) void context.suspend().catch(() => {});
}

function effect(kind: Effect) {
  if (!context || context.state !== 'running') return;
  const now = context.currentTime;
  const pattern: Record<Effect, number[]> = { click: [330], select: [440, 660], unmask: [260, 390, 520], summon: [164, 246, 329, 493], challenge: [110, 165, 220] };
  pattern[kind].forEach((f, i) => tone(f, now + i * 0.07, kind === 'summon' ? 0.55 : 0.22, 0.14, kind === 'challenge' ? 'triangle' : 'sine'));
}

export function useGameSound() {
  const [enabled, setEnabled] = useState(() => { try { return localStorage.getItem(KEY) === 'on'; } catch { return false; } });
  const toggle = useCallback(() => {
    const next = !enabled;
    try { localStorage.setItem(KEY, next ? 'on' : 'off'); } catch { /* storage is optional */ }
    if (next) start(); else stop();
    setEnabled(next);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) { stop(); return; }
    const interact = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return;
      start();
      const target = event.target as HTMLElement | null;
      const button = target?.closest('button');
      if (button && !button.disabled) {
        const kind = button.dataset.sound as Effect | undefined;
        effect(kind && ['summon', 'challenge', 'unmask', 'select'].includes(kind) ? kind : 'click');
      }
    };
    const visibility = () => { if (document.hidden) stop(); };
    document.addEventListener('pointerdown', interact);
    document.addEventListener('keydown', interact);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('pointerdown', interact);
      document.removeEventListener('keydown', interact);
      document.removeEventListener('visibilitychange', visibility);
      stop();
    };
  }, [enabled]);
  return { enabled, toggle };
}
