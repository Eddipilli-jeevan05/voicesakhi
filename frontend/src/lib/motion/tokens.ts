/**
 * Centralized Motion Tokens for VoiceSakhi
 * Designed for a purposeful, restrained, high-craft healthcare experience.
 */

export const transitions = {
  // Springs
  springStiff: { type: 'spring', stiffness: 450, damping: 35 },
  springSnappy: { type: 'spring', stiffness: 350, damping: 28 },
  springSmooth: { type: 'spring', stiffness: 260, damping: 24 },
  springGentle: { type: 'spring', stiffness: 180, damping: 20 },

  // Easing curves (Restrained cubic-bezier curves)
  easeOutCubic: [0.215, 0.61, 0.355, 1],
  easeInOutCubic: [0.645, 0.045, 0.355, 1],
  easeDecelerate: [0.16, 1, 0.3, 1], // Standard crisp deceleration

  // Durations (seconds)
  durationInstant: 0.1,
  durationFast: 0.18,
  durationNormal: 0.28,
  durationModerate: 0.38,
  durationRelaxed: 0.5,
} as const;

export const buttonGestures = {
  tapScale: { scale: 0.98 },
  subtleHover: { y: -1 },
  transition: { duration: 0.12, ease: [0.16, 1, 0.3, 1] },
};
