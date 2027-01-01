// Web Push helpers (pure): key conversion, subscription shape, and which flow to offer.

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const atobFn = globalThis.atob ?? ((s) => Buffer.from(s, 'base64').toString('binary'));
  const raw = atobFn(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function subscriptionToInput(subscription) {
  if (!subscription || typeof subscription.endpoint !== 'string' || !subscription.endpoint) return null;
  // A real PushSubscription has no `keys` property: the keys are only in its toJSON().
  const keys = typeof subscription.toJSON === 'function' ? subscription.toJSON()?.keys : subscription.keys;
  if (!keys || typeof keys.p256dh !== 'string' || !keys.p256dh) return null;
  if (typeof keys.auth !== 'string' || !keys.auth) return null;
  return { endpoint: subscription.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

/**
 * Decides what the "Notify me when locked" control does.
 * - hidden: no VAPID key configured, or this browser cannot do push at all.
 * - ios-sheet: iPhone or iPad browser outside Home Screen mode (push only works from the installed icon).
 * - denied: permission was refused.
 * - direct: ask permission from the tap and subscribe.
 */
export function pushDecision({ hasKey, permission, isIos, standalone, supported }) {
  if (!hasKey) return 'hidden';
  if (permission === 'denied') return 'denied';
  if (isIos && !standalone && permission !== 'granted') return 'ios-sheet';
  if (!supported) return 'hidden';
  return 'direct';
}
