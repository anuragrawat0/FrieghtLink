// Shared animation timings, in seconds. The CSS animations in globals.css repeat some of them.
export const enter = { duration: 0.28, ease: "easeOut" } as const;
export const swap = { duration: 0.2, ease: "easeOut" } as const;
export const crossfade = { duration: 0.12, ease: "easeOut" } as const;
export const glide = { type: "spring", visualDuration: 0.2, bounce: 0 } as const;
export const travel = { duration: 0.7, ease: [0.3, 0, 0.2, 1] } as const;
