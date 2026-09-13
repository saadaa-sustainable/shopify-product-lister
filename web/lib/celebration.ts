/** Optional success feedback: no startup canvas, no repeating animation loop. */
export async function celebrateSuccess(): Promise<void> {
  if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  try {
    const { default: confetti } = await import('canvas-confetti');
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    await confetti({
      particleCount: 48,
      spread: 65,
      startVelocity: 28,
      ticks: 90,
      scalar: 0.8,
      origin: { y: 0.75 },
      colors: ['#E8A020', '#F0C61E', '#1A1712', '#E2DBC7'],
      disableForReducedMotion: true,
    });
  } catch {
    // A blocked optional chunk/canvas must never turn a completed save into an error.
  }
}
