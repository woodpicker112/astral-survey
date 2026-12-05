// Tiny synthesised sounds (WebAudio, no files): a scan blip, a discovery
// chime, a pickup tick and a collision thud. Everything is wrapped so a
// browser without audio, or one that refuses it, simply stays silent. The
// context is made on the first user gesture; M toggles mute.

export function createAudio() {
  let context = null;
  let muted = false;

  function ensure() {
    if (context !== null) return context;
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
    } catch {
      context = null;
    }
    return context;
  }

  function tone(freq, dur, type, gain, when) {
    if (muted) return;
    const ctx = ensure();
    if (ctx === null) return;
    try {
      if (ctx.state === 'suspended') void ctx.resume();
      const start = ctx.currentTime + (when ?? 0);
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      amp.gain.setValueAtTime(0, start);
      amp.gain.linearRampToValueAtTime(gain, start + 0.012);
      amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.05);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    scan() {
      tone(520, 0.18, 'sine', 0.12);
      tone(780, 0.22, 'sine', 0.1, 0.09);
    },
    discovery() {
      tone(523, 0.22, 'triangle', 0.14);
      tone(659, 0.22, 'triangle', 0.14, 0.1);
      tone(784, 0.34, 'triangle', 0.14, 0.2);
      tone(1047, 0.4, 'sine', 0.1, 0.3);
    },
    crystal() {
      tone(880, 0.12, 'sine', 0.1);
      tone(1318, 0.16, 'sine', 0.08, 0.06);
    },
    hit() {
      tone(110, 0.3, 'sawtooth', 0.16);
      tone(70, 0.34, 'square', 0.1, 0.02);
    },
    refuel() {
      tone(392, 0.14, 'sine', 0.09);
      tone(523, 0.18, 'sine', 0.09, 0.08);
    },
  };
}
