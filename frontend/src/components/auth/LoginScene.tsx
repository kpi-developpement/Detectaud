"use client";

import { Canvas } from "@react-three/fiber";
import { useEffect, useState } from "react";
import VoiceOrb, { type OrbState } from "./VoiceOrb";
import styles from "./LoginForm.module.css";

interface Props {
  pulse: number;
  state: OrbState;
}

/** Scène WebGL de la page de connexion : suit le pointeur sur toute la page. */
export default function LoginScene({ pulse, state }: Props) {
  const [ready, setReady] = useState<{ el: HTMLElement; reduced: boolean; theme: "dark" | "light" } | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const read = () =>
      setReady({ el: document.body, reduced: mq.matches, theme: document.documentElement.dataset.theme === "light" ? "light" : "dark" });
    read();
    mq.addEventListener("change", read);
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      mq.removeEventListener("change", read);
      obs.disconnect();
    };
  }, []);

  if (!ready) return <div className={styles.scene} aria-hidden="true" />;

  return (
    <div className={styles.scene} aria-hidden="true">
      <Canvas eventSource={ready.el} eventPrefix="client" dpr={[1, 1.75]} camera={{ position: [0, 0, 5.2], fov: 45 }} gl={{ antialias: true, alpha: true }}>
        <VoiceOrb pulse={pulse} state={state} theme={ready.theme} reducedMotion={ready.reduced} />
      </Canvas>
    </div>
  );
}
