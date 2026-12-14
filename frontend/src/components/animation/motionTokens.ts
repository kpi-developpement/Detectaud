/** Shared motion tokens so every animation in the app speaks the same language. */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const DURATION = { fast: 0.14, base: 0.22, slow: 0.45 } as const;

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
