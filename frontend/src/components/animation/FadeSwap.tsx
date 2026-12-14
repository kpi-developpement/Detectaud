"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";
import { DURATION, EASE_OUT } from "./motionTokens";

interface Props {
  /** Changing this key swaps the content with a cross-fade. */
  swapKey: string | number;
  children: ReactNode;
  className?: string;
}

/** Cross-fade between views (tabs, selected recording) — Framer Motion. */
export default function FadeSwap({ swapKey, children, className }: Props) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={swapKey}
        className={className}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: DURATION.base, ease: EASE_OUT }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
