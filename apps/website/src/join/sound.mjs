// Turn chime: browsers only allow sound after a user gesture, so unlock() runs on the
// "Take a number" tap; ring() then plays the app's chime once per call key.

export function createSound({ url, AudioImpl }) {
  const make = () => {
    const Impl = AudioImpl ?? globalThis.Audio;
    return new Impl(url);
  };
  let unlocked = false;
  let lastKey = null;
  let current = null;

  const playNew = () => {
    const audio = make();
    audio.preload = 'auto';
    current = audio;
    const p = audio.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
    return audio;
  };

  return {
    isUnlocked: () => unlocked,

    // Called from a tap handler. Playing and pausing a silent probe satisfies autoplay rules.
    async unlock() {
      if (unlocked) return true;
      try {
        const probe = playNew();
        probe.pause();
        unlocked = true;
        return true;
      } catch {
        return false;
      }
    },

    ring(key) {
      if (!unlocked || !key || key === lastKey) return false;
      lastKey = key;
      try {
        playNew();
      } catch {
        // No audio output available; the turn screen still shows.
      }
      return true;
    },

    stop() {
      try {
        current?.pause();
      } catch {
        // ignore
      }
      current = null;
    },
  };
}
