"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { prefersReducedMotion } from "./motionTokens";

interface Props {
  value: number;
  duration?: number;
  className?: string;
}

const fmt = new Intl.NumberFormat("fr-FR");

/** Number that rolls from its previous value to the new one (GSAP). */
export default function CountUp({ value, duration = 1.1, className }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const current = useRef({ v: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion()) {
      current.current.v = value;
      el.textContent = fmt.format(value);
      return;
    }
    const tween = gsap.to(current.current, {
      v: value,
      duration,
      ease: "power3.out",
      onUpdate: () => {
        el.textContent = fmt.format(Math.round(current.current.v));
      },
    });
    return () => {
      tween.kill();
    };
  }, [value, duration]);

  return (
    <span ref={ref} className={className} aria-label={fmt.format(value)}>
      0
    </span>
  );
}
