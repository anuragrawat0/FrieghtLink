// Timings from design/ui-revamp/Foundations.dc.html.
export const enter = { duration: 0.28, ease: "easeOut" } as const;
export const swap = { duration: 0.2, ease: "easeOut" } as const;
export const glide = { type: "spring", visualDuration: 0.25, bounce: 0.1 } as const;
export const travel = { duration: 0.7, ease: [0.3, 0, 0.2, 1] } as const;
