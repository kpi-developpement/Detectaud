"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import gsap from "gsap";
import { prefersReducedMotion } from "./motionTokens";

interface Props {
  children: ReactNode;
  className?: string;
}

/**
 * The one orchestrated entrance of the app: elements marked `data-reveal`
 * rise in sequence on first load (GSAP timeline). Runs once.
 */
export default function PageReveal({ children, className }: Props) {
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!root.current || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.from("[data-reveal]", {
        opacity: 0,
        y: 18,
        filter: "blur(6px)",
        duration: 0.9,
        ease: "power3.out",
        stagger: 0.08,
        clearProps: "filter,transform,opacity",
      });
    }, root);
    return () => ctx.revert();
  }, []);

  return (
    <div ref={root} className={className}>
      {children}
    </div>
  );
}
