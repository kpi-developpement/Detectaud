"use client";

import { Canvas } from "@react-three/fiber";
import { useEffect, useState } from "react";
import WaveField from "./WaveField";
import styles from "./InteractiveBackground.module.css";

interface Props {
  /** 0 at rest, 1 while a scan is running. */
  energy?: number;
  theme?: "dark" | "light";
}

/**
 * Full-screen WebGL backdrop (three.js via @react-three/fiber).
 * Sits behind the app, never captures clicks; follows the pointer through `eventSource`.
 * Honors prefers-reduced-motion (frozen frame, no ripple).
 */
export default function InteractiveBackground({ energy = 0, theme = "dark" }: Props) {
  const [reduced, setReduced] = useState(false);
  const [eventSource, setEventSource] = useState<HTMLElement | undefined>(undefined);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    setEventSource(document.body);
    return () => mq.removeEventListener("change", sync);
  }, []);

  if (!eventSource) return <div className={styles.root} aria-hidden="true" />;

  return (
    <div className={styles.root} aria-hidden="true">
      <Canvas
        className={styles.canvas}
        eventSource={eventSource}
        eventPrefix="client"
        dpr={[1, 1.5]}
        camera={{ position: [0, 2.6, 8.5], fov: 50 }}
        gl={{ antialias: false, alpha: true, powerPreference: "low-power" }}
        frameloop={reduced ? "demand" : "always"}
      >
        <WaveField energy={energy} reducedMotion={reduced} theme={theme} />
      </Canvas>
      <div className={styles.vignette} />
    </div>
  );
}
