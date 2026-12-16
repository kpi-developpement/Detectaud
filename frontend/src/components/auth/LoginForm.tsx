"use client";

import dynamic from "next/dynamic";
import { motion, useAnimationControls, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTheme } from "@/lib/theme";
import ThemeToggle from "../layout/ThemeToggle";
import Button from "../ui/Button";
import { Field, TextInput } from "../ui/Field";
import type { OrbState } from "./VoiceOrb";
import styles from "./LoginForm.module.css";

// WebGL uniquement côté navigateur
const LoginScene = dynamic(() => import("./LoginScene"), { ssr: false });

const EASE = [0.22, 1, 0.36, 1] as const;

export default function LoginForm({ next }: { next: string }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pulse, setPulse] = useState(0);
  const [orb, setOrb] = useState<OrbState>("idle");
  const [theme, toggleTheme] = useTheme();
  const card = useAnimationControls();
  const reduced = useReducedMotion();
  const decay = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Chaque frappe fait "parler" la sphère, puis elle se calme
  const bump = useCallback(() => {
    setPulse(1);
    if (decay.current) clearTimeout(decay.current);
    decay.current = setTimeout(() => setPulse(0), 260);
  }, []);
  useEffect(() => () => {
    if (decay.current) clearTimeout(decay.current);
  }, []);

  const fail = (msg: string) => {
    setError(msg);
    setBusy(false);
    setOrb("error");
    setTimeout(() => setOrb("idle"), 900);
    if (!reduced) card.start({ x: [0, -10, 9, -6, 4, 0], transition: { duration: 0.45 } });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setPulse(0.6);
    try {
      const res = await fetch("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        fail(body?.error || "Connexion impossible pour le moment. Réessayez.");
        return;
      }
      setOrb("success");
      setTimeout(() => window.location.assign(next), reduced ? 0 : 650);
    } catch {
      fail("Le serveur ne répond pas. Vérifiez la connexion puis réessayez.");
    }
  };

  return (
    <main className={`${styles.page} ${orb === "success" ? styles.leaving : ""}`}>
      <LoginScene pulse={pulse} state={orb} />

      <div className={styles.toggle}>
        <ThemeToggle theme={theme} onToggle={toggleTheme} />
      </div>

      <motion.section
        className={styles.hero}
        initial={reduced ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: EASE }}
      >
        <span className={styles.eyebrow}>
          <span className={styles.dot} aria-hidden="true" />
          Audit des appels · Kyntus
        </span>
        <h1 className={styles.headline}>
          Chaque appel écouté.
          <br />
          <em>Chaque risque signalé.</em>
        </h1>
        <p className={styles.lede}>Transcription locale, détection de fraude et revue des moments suspects, sur tout l&apos;historique du NAS.</p>
      </motion.section>

      <motion.div
        className={styles.cardWrap}
        initial={reduced ? false : { opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.7, delay: 0.15, ease: EASE }}
      >
        <motion.form className={styles.card} onSubmit={submit} noValidate animate={card}>
          <div className={styles.brand}>
            <span className={styles.mark} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20">
                <path d="M3 12h2l2-6 3 12 3-9 2 6 2-3h4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <div>
              <h2>Detectaud</h2>
              <p>Connectez-vous pour continuer.</p>
            </div>
          </div>

          <Field label="Identifiant" htmlFor="login-username">
            <TextInput
              id="login-username"
              name="username"
              autoComplete="username"
              autoFocus
              required
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setError(null);
                bump();
              }}
            />
          </Field>
          <Field label="Mot de passe" htmlFor="login-password">
            <TextInput
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
                bump();
              }}
            />
          </Field>

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          <Button id="btn-login" type="submit" variant="primary" loading={busy || orb === "success"} disabled={!username.trim() || !password}>
            Se connecter
          </Button>
          <p className={styles.foot}>Accès réservé aux équipes Kyntus. Session valable 12 h.</p>
        </motion.form>
      </motion.div>
    </main>
  );
}
