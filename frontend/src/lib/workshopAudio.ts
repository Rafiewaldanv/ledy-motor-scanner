// Audio cue dan haptics bengkel. AudioContext hanya dibuat setelah gesture user.
let ctx: AudioContext | null = null;
let muted = false;

export function setAudioMuted(value: boolean) { muted = value; }
export function isAudioMuted() { return muted; }

function tone(freq: number, startOffset: number, duration = 0.12) {
  if (muted) return;
  try {
    ctx = ctx ?? new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.12, ctx.currentTime + startOffset);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(ctx.currentTime + startOffset);
    osc.stop(ctx.currentTime + startOffset + duration);
  } catch { /* audio tidak tersedia, abaikan */ }
}

export function vibrate(pattern: number | number[]) {
  try { navigator.vibrate?.(pattern); } catch { /* abaikan */ }
}

export const audioCue = {
  phaseChange() { tone(880, 0, 0.1); vibrate(40); },
  warning() { tone(392, 0, 0.16); tone(311, 0.2, 0.2); vibrate([90, 60, 90]); },
};
