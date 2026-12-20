/**
 * Triggers a light tactile tap vibration on supported Android devices.
 * Safely no-ops on browsers/iOS devices without Vibration API support.
 */
export function tapHaptic(durationMs = 10): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(durationMs);
  } catch {
    // Ignore unsupported or blocked vibration calls
  }
}
