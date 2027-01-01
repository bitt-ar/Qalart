// Turn chime. iOS allows sound per audio *element*: only the element that played inside a
// tap may play later, so the page keeps ONE element for its whole life. unlock() runs inside
// a tap: it plays a short silent WAV on that element; once that resolves, the chime file is
// loaded into the same element and later rings play on it, three times in a row.

export const SILENT_WAV =
  // 0.1 s of 8-bit silence. An empty data chunk is refused by some players, so it has real samples.
  'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACA' + 'gICA'.repeat(266) + 'gA==';

export function createSound({ url, AudioImpl }) {
  let element = null;
  let unlocked = false;
  let unlockPromise = null;
  let lastKey = null;
  let pendingKey = null;
  let repeatsLeft = 0;

  const ensureElement = () => {
    if (!element) {
      const Impl = AudioImpl ?? globalThis.Audio;
      element = new Impl();
      element.addEventListener?.('ended', onEnded);
    }
    return element;
  };

  const playCurrent = () => {
    const p = element.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  };

  function onEnded() {
    if (repeatsLeft <= 1) {
      repeatsLeft = 0;
      return;
    }
    repeatsLeft -= 1;
    element.currentTime = 0;
    playCurrent();
  }

  const ringNow = () => {
    repeatsLeft = 3;
    element.currentTime = 0;
    playCurrent();
  };

  return {
    isUnlocked: () => unlocked,
    // Also true while the tap's unlock is still running: a ring then waits for it.
    isReady: () => unlocked || Boolean(unlockPromise),

    // Call from a tap handler. Everything up to play() is synchronous, as iOS requires.
    unlock() {
      if (unlocked) return Promise.resolve(true);
      if (unlockPromise) return unlockPromise;
      const audio = ensureElement();
      audio.src = SILENT_WAV;
      let playResult;
      try {
        playResult = audio.play();
      } catch {
        return Promise.resolve(false);
      }
      unlockPromise = Promise.resolve(playResult).then(
        () => {
          audio.src = url;
          audio.load?.();
          unlocked = true;
          if (pendingKey) {
            pendingKey = null;
            ringNow();
          }
          return true;
        },
        () => {
          unlockPromise = null;
          pendingKey = null;
          return false;
        },
      );
      return unlockPromise;
    },

    ring(key) {
      if (!key || key === lastKey) return false;
      if (!unlocked) {
        if (!unlockPromise) return false; // no tap yet: a reload shows the turn without sound
        lastKey = key;
        pendingKey = key;
        return true;
      }
      lastKey = key;
      ringNow();
      return true;
    },

    stop() {
      repeatsLeft = 0;
      pendingKey = null;
      if (!unlocked) return; // pausing now would cancel the unlock that is under way
      try {
        element?.pause();
        if (element) element.currentTime = 0;
      } catch {
        // ignore
      }
    },
  };
}
