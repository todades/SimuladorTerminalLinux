// ============================================================
// 🎵 Web Audio API Synthesizer & Mascot Voice — UPTA Terminal Lab
// Efectos de sonido + síntesis de voz por especie y género
// ============================================================

export type SoundType =
  | 'type'
  | 'success'
  | 'error'
  | 'click'
  | 'boot'
  | 'enter'
  | 'delete'
  | 'mascot'
  | 'alert';

export type VoiceSpecies = 'pinguino' | 'zorro' | 'buho' | 'dragon';
export type VoiceGender = 'masculino' | 'femenino';

export interface SpeakMascotOptions {
  force?: boolean;
  hud?: string;
  onStart?: () => void;
  onEnd?: () => void;
}

const VOICE_STORAGE_KEY = 'upta_mascot_voice_enabled';
const VOICE_EVENT = 'upta-mascot-voice-change';

let audioCtx: AudioContext | null = null;
let lastSpokenText = '';
let lastSpokenAt = 0;

function getCtx(): AudioContext {
  if (!audioCtx) {
    const AudioCtxCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioCtxCtor();
  }
  return audioCtx;
}

export function playSound(type: SoundType): void {
  try {
    const ctx = getCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;

    switch (type) {
      case 'type': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1200, now);
        osc.frequency.exponentialRampToValueAtTime(400, now + 0.03);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.04);
        break;
      }
      case 'enter': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.exponentialRampToValueAtTime(80, now + 0.06);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.08);
        break;
      }
      case 'delete': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(200, now);
        osc.frequency.exponentialRampToValueAtTime(800, now + 0.02);
        gain.gain.setValueAtTime(0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.03);
        break;
      }
      case 'success': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = freq;
          const t = now + i * 0.08;
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.linearRampToValueAtTime(0.1, t + 0.04);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
          osc.connect(gain).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.22);
        });
        break;
      }
      case 'error': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.linearRampToValueAtTime(80, now + 0.15);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.linearRampToValueAtTime(0.12, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.3);
        break;
      }
      case 'click': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(800, now);
        osc.frequency.exponentialRampToValueAtTime(600, now + 0.05);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.06);
        break;
      }
      case 'mascot': {
        // Suave doble tono comunicativo de mascota (respaldo y señal auditiva)
        const freqs = [587.33, 880];
        freqs.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          const t = now + idx * 0.07;
          osc.frequency.setValueAtTime(freq, t);
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.linearRampToValueAtTime(0.055, t + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
          osc.connect(gain).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.15);
        });
        break;
      }
      case 'alert': {
        const freqs = [440, 330];
        freqs.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'square';
          const t = now + idx * 0.09;
          osc.frequency.setValueAtTime(freq, t);
          gain.gain.setValueAtTime(0.04, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
          osc.connect(gain).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.13);
        });
        break;
      }
      case 'boot': {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain1 = ctx.createGain();
        const gain2 = ctx.createGain();

        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(60, now);
        osc1.frequency.linearRampToValueAtTime(120, now + 0.5);
        osc1.frequency.linearRampToValueAtTime(60, now + 1.0);
        gain1.gain.setValueAtTime(0.06, now);
        gain1.gain.linearRampToValueAtTime(0.1, now + 0.3);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
        osc1.connect(gain1).connect(ctx.destination);
        osc1.start(now);
        osc1.stop(now + 1.2);

        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(200, now);
        osc2.frequency.exponentialRampToValueAtTime(800, now + 0.8);
        gain2.gain.setValueAtTime(0.03, now);
        gain2.gain.linearRampToValueAtTime(0.07, now + 0.5);
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
        osc2.connect(gain2).connect(ctx.destination);
        osc2.start(now);
        osc2.stop(now + 0.9);
        break;
      }
    }
  } catch {
    // Audio context not available — silently ignore
  }
}

/** Resume audio context on first user interaction */
export function initAudio(): void {
  try {
    const ctx = getCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    // ignore
  }
}

// ═══════════════════════════════════════════════════════════
// 🗣️ MOTOR DE VOZ DE LA MASCOTA (Web Speech + Respaldo Synth)
// ═══════════════════════════════════════════════════════════

interface VoiceProfile {
  pitch: number;
  rate: number;
}

const VOICE_PROFILES: Record<VoiceSpecies, Record<VoiceGender, VoiceProfile>> = {
  pinguino: {
    masculino: { pitch: 0.96, rate: 1.03 },
    femenino:  { pitch: 1.20, rate: 1.04 },
  },
  zorro: {
    masculino: { pitch: 1.12, rate: 1.10 },
    femenino:  { pitch: 1.32, rate: 1.12 },
  },
  buho: {
    masculino: { pitch: 0.88, rate: 0.95 },
    femenino:  { pitch: 1.10, rate: 0.97 },
  },
  dragon: {
    masculino: { pitch: 0.78, rate: 0.96 },
    femenino:  { pitch: 1.04, rate: 0.99 },
  },
};

function normalizeSpecies(species?: string | null): VoiceSpecies {
  if (species === 'zorro' || species === 'buho' || species === 'dragon' || species === 'pinguino') {
    return species;
  }
  return 'pinguino';
}

function normalizeGender(gender?: string | null): VoiceGender {
  return gender === 'femenino' ? 'femenino' : 'masculino';
}

export function isMascotVoiceEnabled(): boolean {
  try {
    const val = localStorage.getItem(VOICE_STORAGE_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setMascotVoiceEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(VOICE_STORAGE_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
  if (!enabled) {
    stopMascotSpeech();
  }
  try {
    window.dispatchEvent(new CustomEvent(VOICE_EVENT, { detail: enabled }));
  } catch {
    // ignore
  }
}

export function onMascotVoiceChange(cb: (enabled: boolean) => void): () => void {
  const handler = (e: Event) => {
    const ce = e as CustomEvent<boolean>;
    cb(typeof ce.detail === 'boolean' ? ce.detail : isMascotVoiceEnabled());
  };
  window.addEventListener(VOICE_EVENT, handler);
  return () => window.removeEventListener(VOICE_EVENT, handler);
}

/** Limpia emojis, ANSI y símbolos técnicos para lectura natural en español */
export function cleanSpeechText(raw: string): string {
  if (!raw) return '';
  let text = raw
    // ANSI escapes
    .replace(/\x1b\[[0-9;]*m/g, '')
    // Emojis y pictogramas unicode
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}]/gu, ' ')
    // Símbolos de interfaz/código
    .replace(/[`*_#•●✓✔⚠✦→←↑↓═║╔╗╚╝╠╣─]/g, ' ')
    .replace(/\|\|/g, ' o ')
    .replace(/\|/g, ', tubería, ')
    .replace(/>>/g, ', anexar a, ')
    .replace(/>/g, ', redirigir a, ')
    .replace(/&&/g, ', y luego, ')
    .replace(/~\//g, 'home ')
    .replace(/\s+/g, ' ')
    .trim();

  // Quita comas huérfanas al principio
  text = text.replace(/^[,.\s]+/, '').trim();
  // La mascota habla corto: máximo ~170 caracteres
  if (text.length > 170) {
    const cut = text.slice(0, 170);
    const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf(', '), cut.lastIndexOf(' '));
    text = (stop > 60 ? cut.slice(0, stop) : cut.trimEnd()) + '…';
  }
  return text;
}

function selectSpanishVoice(gender: VoiceGender): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  const spanish = voices.filter((v) => v.lang.toLowerCase().startsWith('es'));
  const pool = spanish.length > 0 ? spanish : voices;

  const femHints = ['helena', 'sabina', 'paulina', 'monica', 'mónica', 'lucia', 'lucía', 'elena', 'laura', 'maria', 'maría', 'sofia', 'sofía', 'female', 'mujer'];
  const mascHints = ['pablo', 'jorge', 'raul', 'raúl', 'alvaro', 'álvaro', 'diego', 'carlos', 'male', 'hombre'];

  const hints = gender === 'femenino' ? femHints : mascHints;
  const genderMatch = pool.find((v) => hints.some((h) => v.name.toLowerCase().includes(h)));
  if (genderMatch) return genderMatch;

  // Preferir es-VE, es-419, es-MX, es-ES
  const preferredLangs = ['es-ve', 'es-419', 'es-mx', 'es-es', 'es-us'];
  for (const lang of preferredLangs) {
    const found = pool.find((v) => v.lang.toLowerCase() === lang);
    if (found) return found;
  }
  return pool[0] || null;
}

export function stopMascotSpeech(): void {
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore
  }
}

function playFallbackCue(hud?: string): void {
  if (hud === 'alert' || hud === 'warning') {
    playSound('alert');
  } else {
    playSound('mascot');
  }
}

export function speakMascotMessage(
  message: string,
  species?: string | null,
  gender?: string | null,
  opts: SpeakMascotOptions = {},
): void {
  if (!message || !message.trim()) return;
  if (!isMascotVoiceEnabled()) return;

  const clean = cleanSpeechText(message);
  if (!clean) {
    playFallbackCue(opts.hud);
    return;
  }

  const now = Date.now();
  if (!opts.force && clean === lastSpokenText && now - lastSpokenAt < 900) {
    return;
  }
  lastSpokenText = clean;
  lastSpokenAt = now;

  // Siempre emite un tono sutil inicial de mascota para garantizar feedback auditivo inmediato
  playFallbackCue(opts.hud);

  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    return;
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const sp = normalizeSpecies(species);
    const gd = normalizeGender(gender);
    const profile = VOICE_PROFILES[sp][gd];

    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = 'es-VE';

    let pitch = profile.pitch;
    let rate = profile.rate;
    if (opts.hud === 'alert') {
      rate = Math.min(1.25, rate + 0.08);
      pitch = Math.min(1.5, pitch + 0.05);
    } else if (opts.hud === 'success') {
      pitch = Math.min(1.5, pitch + 0.06);
    }

    utter.pitch = pitch;
    utter.rate = rate;
    utter.volume = 0.92;

    const voice = selectSpanishVoice(gd);
    if (voice) {
      utter.voice = voice;
      utter.lang = voice.lang;
    }

    utter.onstart = () => {
      opts.onStart?.();
    };
    utter.onend = () => {
      opts.onEnd?.();
    };
    utter.onerror = () => {
      opts.onEnd?.();
      // El tono fallback ya sonó arriba
    };

    synth.speak(utter);
  } catch {
    opts.onEnd?.();
  }
}
