"use client";

import { AnimatePresence, motion } from "framer-motion";
import { DURATION, EASE_OUT } from "../animation/motionTokens";
import styles from "./Toast.module.css";

export default function Toast({ message, onClose }: { message: string | null; onClose: () => void }) {
  return (
    <div className={styles.region} aria-live="polite">
      <AnimatePresence>
        {message && (
          <motion.div
            key={message}
            role="status"
            className={styles.toast}
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: DURATION.base, ease: EASE_OUT }}
          >
            <span>{message}</span>
            <button type="button" className={styles.close} onClick={onClose} aria-label="Fermer la notification">
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
