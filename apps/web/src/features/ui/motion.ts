// Shared timings: 150ms for hover and press, 200–300ms for entrances and layout.
export const easeSoft = [0.22, 0.8, 0.3, 1] as const;
export const enter = { duration: 0.26, ease: easeSoft };
export const swap = { duration: 0.18, ease: easeSoft };
export const glide = { type: "spring", stiffness: 520, damping: 46, mass: 0.9 } as const;
